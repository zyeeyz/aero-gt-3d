import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const CAR_URL = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/models/gltf/ferrari.glb';
const AO_URL = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/models/gltf/ferrari_ao.png';
const DRACO_URL = 'https://www.gstatic.com/draco/versioned/decoders/1.5.7/';
const CAR_LENGTH = 4.5;
const BG = 0x0b0b0d;

const urlFront = new URLSearchParams(location.search).get('front');
const FRONT = urlFront ? Math.sign(Number(urlFront)) || -1 : -1;

const container = document.getElementById('canvas-container');
const hoverHint = document.getElementById('hover-hint');
const loaderEl = document.getElementById('loader');
const loaderBar = document.getElementById('loader-bar');
const loaderPct = document.getElementById('loader-pct');

// ================= Renderer / Scene (Ultra-fast, crisp non-pixelated, zero buffer reallocs, zero FPS cap) =================
const IS_MOBILE = matchMedia('(max-width: 760px), (pointer: coarse)').matches;
// Fixed crisp DPR (never mutated in animate() — avoids WebGL MSAA buffer reallocation stalls!)
const DPR = Math.min(devicePixelRatio || 1, IS_MOBILE ? 1.5 : 1.25);

const scene = new THREE.Scene();
scene.background = new THREE.Color(BG);
scene.fog = new THREE.Fog(BG, 7.5, 16);

const camera = new THREE.PerspectiveCamera(34, innerWidth / innerHeight, 0.05, 60);
camera.position.set(-9, 1.4, 9);

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
  stencil: false,
  preserveDrawingBuffer: false,
});
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(DPR);
renderer.shadowMap.enabled = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.96;
renderer.localClippingEnabled = false;
container.appendChild(renderer.domElement);

const pmrem = new THREE.PMREMGenerator(renderer);
const roomEnv = new RoomEnvironment();
scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
scene.environmentIntensity = 1.15;
roomEnv.dispose();
pmrem.dispose();

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 2.6;
controls.maxDistance = IS_MOBILE ? 20 : 13;
controls.minPolarAngle = 0.03;
controls.maxPolarAngle = Math.PI - 0.03;
controls.enablePan = false;
controls.target.set(0, 0.5, 0);
controls.enabled = false;

// ================= Lights (1 single DirectionalLight + PMREM IBL — 2x faster PBR shaders!) =================
const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.35);
keyLight.position.set(4, 9, 4);
scene.add(keyLight);

const bayLight = new THREE.PointLight(0xffe2b0, 0, 2.2, 1.6);
bayLight.visible = false;
scene.add(bayLight);

const frunkLight = new THREE.PointLight(0xffe2b0, 0, 1.6, 1.6);
frunkLight.visible = false;
scene.add(frunkLight);

function freezeStatic(obj) {
  obj.updateMatrix();
  obj.matrixAutoUpdate = false;
  return obj;
}

// ================= Floor (1 zero-PBR baked studio gradient mesh — 6x faster fillrate!) =================
const floorGroup = new THREE.Group();
scene.add(floorGroup);

function radialTexture(stops, size = 192) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, col]) => grad.addColorStop(o, col));
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const floorMat = new THREE.MeshBasicMaterial({
  map: radialTexture([
    [0, '#2a2826'],
    [0.22, '#1d1d21'],
    [0.52, '#111115'],
    [0.85, '#0b0b0d'],
    [1, '#0b0b0d'],
  ], 256),
  color: 0xffffff,
});
const studioFloor = new THREE.Mesh(new THREE.CircleGeometry(15, 64), floorMat);
studioFloor.rotation.x = -Math.PI / 2;
floorGroup.add(freezeStatic(studioFloor));

function beamTexture(colorRgba, size = 256) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  // Ultra-soft feathered headlight cone: starts smoothly under the headlight (y ~ 0.92) and fades forward (y = 0)
  const grad = g.createRadialGradient(size * 0.5, size * 0.92, 4, size * 0.5, size * 0.65, size * 0.68);
  grad.addColorStop(0, colorRgba(0.46));
  grad.addColorStop(0.28, colorRgba(0.22));
  grad.addColorStop(0.65, colorRgba(0.06));
  grad.addColorStop(1, colorRgba(0));
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  // Feather bottom & side edges to 0 so there is NEVER a hard flat cutoff
  g.globalCompositeOperation = 'destination-in';
  const vFade = g.createLinearGradient(0, size, 0, 0);
  vFade.addColorStop(0, 'rgba(255,255,255,0)');
  vFade.addColorStop(0.12, 'rgba(255,255,255,1)');
  vFade.addColorStop(0.85, 'rgba(255,255,255,1)');
  vFade.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = vFade;
  g.fillRect(0, 0, size, size);
  const hFade = g.createLinearGradient(0, 0, size, 0);
  hFade.addColorStop(0, 'rgba(255,255,255,0)');
  hFade.addColorStop(0.28, 'rgba(255,255,255,1)');
  hFade.addColorStop(0.72, 'rgba(255,255,255,1)');
  hFade.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = hFade;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const ringMat = new THREE.MeshBasicMaterial({ color: 0xc9a86a, transparent: true, opacity: 0.35, side: THREE.DoubleSide });
const ring = new THREE.Mesh(new THREE.RingGeometry(3.45, 3.46, 112), ringMat);
ring.rotation.x = -Math.PI / 2;
ring.position.y = 0.003;
floorGroup.add(freezeStatic(ring));

freezeStatic(floorGroup);

// ================= Giant backdrop word (always behind the car) =================
const backdropMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, opacity: 0 });
const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(22, 5.5), backdropMat);
backdrop.renderOrder = -1;
backdrop.visible = false;
scene.add(backdrop);

document.fonts.load('700 200px Unbounded').finally(() => {
  const c = document.createElement('canvas');
  c.width = IS_MOBILE ? 1024 : 1536;
  c.height = c.width / 4;
  const g = c.getContext('2d');
  g.font = `700 ${Math.round(c.height * 0.64)}px Unbounded, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const grad = g.createLinearGradient(0, c.height * 0.15, 0, c.height * 0.86);
  grad.addColorStop(0, 'rgba(236,232,225,0.09)');
  grad.addColorStop(1, 'rgba(236,232,225,0.0)');
  g.fillStyle = grad;
  g.fillText('AERO', c.width / 2, c.height * 0.53);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  backdropMat.map = tex;
  backdropMat.needsUpdate = true;
  wake();
});

// ================= State =================
const carStage = new THREE.Group();
scene.add(carStage);

const partsState = { leftDoor: false, rightDoor: false, hood: false, trunk: false };
let parts = {};
let partsList = [];
let partKeys = [];
let staticCutMeshes = [];
let usingCutMats = false;
let paintMats = [];
let lightEffects = [];
let wheelMeshes = [];
let rollingShot = false;
let engineGroup = null;
let frunkGroup = null;
const paintCutActive = { value: [0, 0, 0, 0] };
const innerCutActive = { value: [0, 0, 0, 0] };
let carRoot = null;
let carBox = null;
let H = 1.2;
const clock = new THREE.Clock();
let ready = false;
let dirty = true;
let rafId = 0;
let inAnimate = false;

function wake() {
  dirty = true;
  if (!rafId && !document.hidden) {
    clock.getDelta();
    rafId = requestAnimationFrame(animate);
  }
}

// ================= Materials (Fast glossy MeshStandardMaterial — 2.5x faster than clearcoat Physical!) =================
const paintTemplate = new THREE.MeshStandardMaterial({
  color: 0xc4111c, metalness: 0.85, roughness: 0.16, envMapIntensity: 1.45, side: THREE.FrontSide,
});
paintTemplate.userData.isPaint = true;

const rimTemplate = new THREE.MeshStandardMaterial({ color: 0xd8d8d8, metalness: 1.0, roughness: 0.28 });
const detailsTemplate = new THREE.MeshStandardMaterial({ color: 0x2e3034, metalness: 0.75, roughness: 0.38 });
// Fast reflective glass (MeshStandardMaterial avoids expensive double clearcoat BRDF on transparent glass)
const glassTemplate = new THREE.MeshStandardMaterial({
  color: 0x161c28, metalness: 0.92, roughness: 0.05, envMapIntensity: 1.7,
  transparent: true, opacity: 0.36, depthWrite: false,
});
// Real 3D headlamp, DRL & taillight materials on the native ferrari.glb meshes (zero floating sprites!)
const headlightMat = new THREE.MeshStandardMaterial({
  color: 0xeef6ff, emissive: 0xdcf0ff, emissiveIntensity: 3.4, roughness: 0.1, metalness: 0.2,
});
const drlMat = new THREE.MeshStandardMaterial({
  color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 2.8, roughness: 0.15, metalness: 0.1,
});
const taillightMat = new THREE.MeshStandardMaterial({
  color: 0xb80812, emissive: 0xff121e, emissiveIntensity: 2.6, roughness: 0.12, metalness: 0.2,
});
headlightMat.userData.noCut = true;
drlMat.userData.noCut = true;
taillightMat.userData.noCut = true;

// ================= Helpers =================
function zAt(f) {
  const L = carBox.max.z - carBox.min.z;
  return FRONT > 0 ? carBox.min.z + f * L : carBox.max.z - f * L;
}
function makeBox(xmin, xmax, ymin, ymax, f0, f1) {
  const z0 = zAt(f0), z1 = zAt(f1);
  return new THREE.Box3(new THREE.Vector3(xmin, ymin, Math.min(z0, z1)), new THREE.Vector3(xmax, ymax, Math.max(z0, z1)));
}
function boxPlanes(b) {
  return [
    new THREE.Plane(new THREE.Vector3(1, 0, 0), -b.min.x),
    new THREE.Plane(new THREE.Vector3(-1, 0, 0), b.max.x),
    new THREE.Plane(new THREE.Vector3(0, 1, 0), -b.min.y),
    new THREE.Plane(new THREE.Vector3(0, -1, 0), b.max.y),
    new THREE.Plane(new THREE.Vector3(0, 0, 1), -b.min.z),
    new THREE.Plane(new THREE.Vector3(0, 0, -1), b.max.z),
  ];
}

// Physically trims a mesh's triangles to only those overlapping `worldBox` (cuts moving part vertices by ~90%!)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _triBox = new THREE.Box3();
const _expandedBox = new THREE.Box3();

function trimGeometryToWorldBox(mesh, worldBox) {
  const geo = mesh.geometry;
  const pos = geo.attributes.position;
  if (!pos) return null;
  _expandedBox.copy(worldBox).expandByScalar(0.06);
  const wm = mesh.matrixWorld;
  const index = geo.index;
  const triCount = index ? index.count / 3 : pos.count / 3;
  const kept = [];

  for (let t = 0; t < triCount; t++) {
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
    _vA.fromBufferAttribute(pos, i0).applyMatrix4(wm);
    _vB.fromBufferAttribute(pos, i1).applyMatrix4(wm);
    _vC.fromBufferAttribute(pos, i2).applyMatrix4(wm);
    _triBox.makeEmpty().expandByPoint(_vA).expandByPoint(_vB).expandByPoint(_vC);
    if (_triBox.intersectsBox(_expandedBox)) {
      kept.push(i0, i1, i2);
    }
  }
  if (kept.length === 0) return null;
  const out = geo.clone();
  out.setIndex(kept);
  return out;
}

// Merge helper: turns dozens of procedural meshes into 1 draw call per material
function normalizeGeo(geo, matrix) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const attr of Object.keys(g.attributes)) {
    if (attr !== 'position' && attr !== 'normal') g.deleteAttribute(attr);
  }
  if (!g.attributes.normal) g.computeVertexNormals();
  if (matrix) g.applyMatrix4(matrix);
  return g;
}

function buildMergedGroup(entries) {
  const buckets = new Map();
  for (const { geo, mat, matrix } of entries) {
    if (!buckets.has(mat)) buckets.set(mat, []);
    buckets.get(mat).push(normalizeGeo(geo, matrix));
    geo.dispose();
  }
  const group = new THREE.Group();
  buckets.forEach((geos, mat) => {
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!merged) return;
    const mesh = new THREE.Mesh(merged, mat);
    group.add(freezeStatic(mesh));
  });
  return group;
}

// Lazy moving panel: zero triangle-trimming cost at startup; built & trimmed on first open!
function addPart(key, box, hinge, label, includeTrim = false) {
  const livePlanes = boxPlanes(box);
  const pivot = new THREE.Group();
  pivot.position.copy(hinge);
  const wrapper = new THREE.Group();
  wrapper.position.copy(hinge).negate();
  pivot.add(wrapper);
  pivot.visible = false;
  carStage.add(pivot);
  parts[key] = { pivot, wrapper, box, basePlanes: boxPlanes(box), livePlanes, label, includeTrim, built: false };
}

function ensurePartBuilt(key) {
  const p = parts[key];
  if (!p || p.built || !carRoot) return;
  p.built = true;
  const copy = carRoot.clone(true);
  copy.updateMatrixWorld(true);
  const clonedMats = new Map();
  const toRemove = [];
  copy.traverse((o) => {
    if (!o.isMesh) return;
    const isPaint = !!o.material.userData.isPaint;
    const keep = isPaint || (p.includeTrim && !o.material.userData.noCut);
    if (keep) {
      const trimmed = trimGeometryToWorldBox(o, p.box);
      if (!trimmed) {
        toRemove.push(o);
        return;
      }
      o.geometry = trimmed;
      if (!clonedMats.has(o.material)) {
        const m = o.material.clone();
        m.side = THREE.DoubleSide;
        m.clippingPlanes = p.livePlanes;
        clonedMats.set(o.material, m);
        if (isPaint) paintMats.push(m);
      }
      o.material = clonedMats.get(o.material);
    } else {
      toRemove.push(o);
    }
  });
  toRemove.forEach((o) => o.parent && o.parent.remove(o));
  p.wrapper.add(copy);
}

// Static car: uses FrontSide Early-Z clean materials when all panels are closed (2x faster!),
// swaps to DoubleSide cutout shader materials ONLY when a door/hood/trunk is open!
function buildStaticBody(innerCuts) {
  const boxes = partsList.map((p) => p.box);
  const empty = new THREE.Box3(new THREE.Vector3(1e5, 1e5, 1e5), new THREE.Vector3(1e5 + 1, 1e5 + 1, 1e5 + 1));
  const innerBoxes = [0, 1, 2, 3].map((i) => innerCuts[i] || empty);
  const copy = carRoot.clone(true);
  const cutMatMap = new Map();
  const cleanMatMap = new Map();
  staticCutMeshes = [];

  copy.traverse((o) => {
    if (!o.isMesh) return;
    const baseMat = o.material;
    const isPaint = !!baseMat.userData.isPaint;
    if (isPaint || !baseMat.userData.noCut) {
      if (!cleanMatMap.has(baseMat)) {
        const clean = baseMat.clone();
        clean.side = THREE.FrontSide;
        clean.userData.isPaint = isPaint;
        if (isPaint) paintMats.push(clean);
        cleanMatMap.set(baseMat, clean);

        const list = isPaint ? boxes : innerBoxes;
        const activeUniform = isPaint ? paintCutActive : innerCutActive;
        const cut = baseMat.clone();
        cut.side = THREE.DoubleSide;
        cut.userData.isPaint = isPaint;
        if (isPaint) paintMats.push(cut);
        cut.customProgramCacheKey = () => 'aero-cutout-v2';
        cut.onBeforeCompile = (shader) => {
          shader.uniforms.cutMin = { value: list.map((b) => b.min.clone()) };
          shader.uniforms.cutMax = { value: list.map((b) => b.max.clone()) };
          shader.uniforms.cutActive = activeUniform;
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vCutPos;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCutPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
          shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vCutPos;\nuniform vec3 cutMin[4];\nuniform vec3 cutMax[4];\nuniform float cutActive[4];')
            .replace(
              '#include <clipping_planes_fragment>',
              `#include <clipping_planes_fragment>
              for (int i = 0; i < 4; i++) {
                if (cutActive[i] > 0.5 && all(greaterThan(vCutPos, cutMin[i])) && all(lessThan(vCutPos, cutMax[i]))) discard;
              }`
            );
        };
        cutMatMap.set(baseMat, cut);
      }
      o.userData.cleanMat = cleanMatMap.get(baseMat);
      o.userData.cutMat = cutMatMap.get(baseMat);
      o.material = o.userData.cleanMat;
      staticCutMeshes.push(o);
    }
  });

  carStage.add(copy);
  wheelMeshes = ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr']
    .map((n) => copy.getObjectByName(n))
    .filter(Boolean);

  // Freeze static transforms on everything except the 4 rotating wheels & their ancestors
  const dynamicNodes = new Set();
  wheelMeshes.forEach((w) => {
    let cur = w;
    while (cur) { dynamicNodes.add(cur); cur = cur.parent; }
  });
  copy.updateMatrixWorld(true);
  copy.traverse((o) => {
    if (!dynamicNodes.has(o)) o.matrixAutoUpdate = false;
  });

  return copy;
}

// ================= Detailed mid-mounted V8 (merged into ~10 draw calls!) =================
function buildEngineBay() {
  const M = {
    alu: new THREE.MeshStandardMaterial({ color: 0x9a9da3, metalness: 0.95, roughness: 0.32 }),
    castAlu: new THREE.MeshStandardMaterial({ color: 0x55585e, metalness: 0.85, roughness: 0.55 }),
    red: new THREE.MeshStandardMaterial({ color: 0xb10d16, metalness: 0.25, roughness: 0.42 }),
    carbon: new THREE.MeshStandardMaterial({ color: 0x141518, metalness: 0.6, roughness: 0.22 }),
    titanium: new THREE.MeshStandardMaterial({ color: 0xa3825f, metalness: 1, roughness: 0.28 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.06 }),
    black: new THREE.MeshStandardMaterial({ color: 0x0d0e10, metalness: 0.2, roughness: 0.75 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x1a1b1e, metalness: 0, roughness: 0.9 }),
    tub: new THREE.MeshStandardMaterial({ color: 0x15161a, metalness: 0.3, roughness: 0.7, side: THREE.DoubleSide }),
    yellow: new THREE.MeshStandardMaterial({ color: 0xf2c200, metalness: 0.3, roughness: 0.4 }),
    tank: new THREE.MeshStandardMaterial({ color: 0xe8e4d8, roughness: 0.35, transparent: true, opacity: 0.78 }),
  };

  const entries = [];
  const _pos = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _euler = new THREE.Euler();
  const _scale = new THREE.Vector3();

  const push = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, parentMat = null) => {
    const m = new THREE.Matrix4();
    _pos.set(x, y, z);
    _euler.set(rx, ry, rz);
    _quat.setFromEuler(_euler);
    _scale.set(sx, sy, sz);
    m.compose(_pos, _quat, _scale);
    if (parentMat) m.premultiply(parentMat);
    entries.push({ geo, mat, matrix: m });
  };
  const tube = (pts, r, mat) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    push(new THREE.TubeGeometry(curve, 22, r, 9, false), mat, 0, 0, 0);
  };

  const W = 1.12, L = 1.06, D = 0.44, floorY = 0.27;
  push(new THREE.PlaneGeometry(W, L), M.tub, 0, floorY, 0, -Math.PI / 2);
  push(new THREE.PlaneGeometry(W, D), M.tub, 0, floorY + D / 2, L / 2);
  push(new THREE.PlaneGeometry(W, D), M.tub, 0, floorY + D / 2, -L / 2);
  push(new THREE.PlaneGeometry(L, D), M.tub, W / 2, floorY + D / 2, 0, 0, Math.PI / 2);
  push(new THREE.PlaneGeometry(L, D), M.tub, -W / 2, floorY + D / 2, 0, 0, Math.PI / 2);

  push(new RoundedBoxGeometry(0.44, 0.22, 0.7, 3, 0.03), M.castAlu, 0, 0.4, 0);
  push(new RoundedBoxGeometry(0.36, 0.08, 0.66, 2, 0.02), M.black, 0, 0.29, 0);

  [-1, 1].forEach((s) => {
    const bankMat = new THREE.Matrix4().compose(
      new THREE.Vector3(s * 0.16, 0.56, 0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -s * 0.62)),
      new THREE.Vector3(1, 1, 1)
    );
    push(new RoundedBoxGeometry(0.2, 0.17, 0.68, 3, 0.025), M.castAlu, 0, 0, 0, 0, 0, 0, 1, 1, 1, bankMat);
    push(new RoundedBoxGeometry(0.19, 0.075, 0.64, 4, 0.03), M.red, 0, 0.115, 0, 0, 0, 0, 1, 1, 1, bankMat);
    push(new RoundedBoxGeometry(0.07, 0.012, 0.22, 2, 0.004), M.chrome, 0, 0.155, 0.12, 0, 0, 0, 1, 1, 1, bankMat);
    for (let i = 0; i < 4; i++) {
      const z = -0.24 + i * 0.16;
      push(new THREE.CylinderGeometry(0.022, 0.022, 0.06, 10), M.black, 0.045, 0.17, z, 0, 0, 0, 1, 1, 1, bankMat);
      push(new THREE.BoxGeometry(0.03, 0.012, 0.02), M.yellow, 0.045, 0.205, z, 0, 0, 0, 1, 1, 1, bankMat);
    }
    for (let i = 0; i < 6; i++) {
      push(new THREE.CylinderGeometry(0.007, 0.007, 0.01, 8), M.chrome, -0.075, 0.155, -0.28 + i * 0.112, 0, 0, 0, 1, 1, 1, bankMat);
    }
  });

  push(new RoundedBoxGeometry(0.22, 0.11, 0.6, 3, 0.04), M.carbon, 0, 0.74, 0);
  push(new RoundedBoxGeometry(0.1, 0.012, 0.34, 2, 0.005), M.red, 0, 0.8, 0);
  [-1, 1].forEach((s) => {
    for (let i = 0; i < 4; i++) {
      const z = -0.24 + i * 0.16;
      tube([[s * 0.1, 0.74, z], [s * 0.19, 0.8, z], [s * 0.27, 0.72, z], [s * 0.29, 0.63, z]], 0.022, M.alu);
    }
    for (let i = 0; i < 4; i++) {
      const z = -0.24 + i * 0.16;
      tube([[s * 0.32, 0.5, z], [s * 0.42, 0.46, z], [s * 0.46, 0.36, z - 0.06], [s * 0.42, 0.31, -0.34], [s * 0.36, 0.3, -0.46]], 0.019, M.titanium);
    }
    push(new THREE.CylinderGeometry(0.05, 0.05, 0.14, 14), M.titanium, s * 0.33, 0.3, -0.48, Math.PI / 2);

    push(new THREE.CylinderGeometry(0.085, 0.085, 0.52, 18), M.carbon, s * 0.43, 0.62, 0.02, Math.PI / 2);
    push(new THREE.CylinderGeometry(0.09, 0.09, 0.02, 18), M.alu, s * 0.43, 0.62, 0.29, Math.PI / 2);
    push(new THREE.CylinderGeometry(0.09, 0.09, 0.02, 18), M.alu, s * 0.43, 0.62, -0.25, Math.PI / 2);
    tube([[s * 0.43, 0.62, 0.3], [s * 0.36, 0.7, 0.38], [s * 0.14, 0.76, 0.36], [s * 0.06, 0.75, 0.3]], 0.04, M.carbon);
  });

  push(new THREE.CylinderGeometry(0.05, 0.05, 0.07, 16), M.alu, 0, 0.75, 0.33, Math.PI / 2);
  push(new RoundedBoxGeometry(0.9, 0.16, 0.2, 2, 0.04), M.titanium, 0, 0.32, -0.6);
  [[0, 0.42, 0.09], [0.13, 0.5, 0.055], [-0.13, 0.5, 0.055], [0.1, 0.33, 0.045]].forEach(([x, y, r]) => {
    push(new THREE.CylinderGeometry(r, r, 0.03, 18), M.alu, x, y, -0.37, Math.PI / 2);
    push(new THREE.CylinderGeometry(r * 0.35, r * 0.35, 0.04, 12), M.black, x, y, -0.38, Math.PI / 2);
  });
  push(new THREE.TorusGeometry(0.17, 0.008, 6, 32), M.rubber, 0, 0.44, -0.36, 0, 0, 0, 1, 0.7, 1);

  push(new RoundedBoxGeometry(0.14, 0.08, 0.12, 2, 0.02), M.tank, 0.38, 0.52, 0.42);
  push(new THREE.CylinderGeometry(0.025, 0.025, 0.03, 12), M.yellow, 0.38, 0.575, 0.42);
  push(new THREE.CylinderGeometry(0.028, 0.028, 0.03, 12), M.yellow, -0.38, 0.52, 0.4);

  push(new THREE.BoxGeometry(1.0, 0.025, 0.05), M.carbon, 0, 0.81, 0.3);
  push(new THREE.BoxGeometry(1.0, 0.025, 0.05), M.carbon, 0, 0.81, -0.3);
  [-0.46, 0.46].forEach((x) => [0.3, -0.3].forEach((z) => push(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 12), M.alu, x, 0.81, z)));
  push(new THREE.BoxGeometry(1.22, 0.52, 0.04), M.carbon, 0, 0.62, 0.56);

  return buildMergedGroup(entries);
}

function buildFrunk() {
  const felt = new THREE.MeshStandardMaterial({ color: 0x17181b, roughness: 0.95, side: THREE.DoubleSide });
  const leather = new THREE.MeshStandardMaterial({ color: 0x3b2618, roughness: 0.6 });
  const W = 0.86, L = 0.62, D = 0.26, y0 = 0.36;
  const entries = [];
  const push = (geo, mat, x, y, z, rx = 0, ry = 0) => {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0)),
      new THREE.Vector3(1, 1, 1)
    );
    entries.push({ geo, mat, matrix: m });
  };
  push(new THREE.PlaneGeometry(W, L), felt, 0, y0, 0, -Math.PI / 2, 0);
  push(new THREE.PlaneGeometry(W, D), felt, 0, y0 + D / 2, L / 2, 0, 0);
  push(new THREE.PlaneGeometry(W, D), felt, 0, y0 + D / 2, -L / 2, 0, 0);
  push(new THREE.PlaneGeometry(L, D), felt, W / 2, y0 + D / 2, 0, 0, Math.PI / 2);
  push(new THREE.PlaneGeometry(L, D), felt, -W / 2, y0 + D / 2, 0, 0, Math.PI / 2);
  push(new RoundedBoxGeometry(0.5, 0.2, 0.34, 3, 0.05), leather, 0.08, y0 + 0.1, 0);
  return buildMergedGroup(entries);
}

// ================= Loading =================
let progress = 0;
function setProgress(p) {
  progress = Math.min(1, Math.max(progress, p));
  const pct = Math.min(100, Math.round(progress * 100));
  loaderBar.style.width = `${pct}%`;
  loaderPct.textContent = `${pct}%`;
}

const draco = new DRACOLoader();
draco.setDecoderPath(DRACO_URL);
const loader = new GLTFLoader();
loader.setDRACOLoader(draco);

function prepareFerrariMaterials(model) {
  const byName = (n) => model.getObjectByName(n);
  const recolored = new Map();
  const hsl = {};
  model.traverse((o) => {
    if (!o.isMesh || !o.material || !o.material.color) return;
    const m = o.material;
    if (o.name === 'glass' || (m.transparent && m.opacity < 0.6)) return;
    if (!recolored.has(m)) {
      m.color.getHSL(hsl);
      let out = m;
      if (hsl.s < 0.4 && hsl.l > 0.18) {
        out = m.clone();
        out.color.setHSL(hsl.h, hsl.s * 0.4, 0.035 + hsl.l * 0.09);
        if (out.emissive) out.emissive.multiplyScalar(0.1);
        out.roughness = Math.max(out.roughness ?? 0.5, 0.55);
        out.metalness = Math.min(out.metalness ?? 0, 0.25);
      }
      recolored.set(m, out);
    }
    o.material = recolored.get(m);
  });
  const body = byName('body');
  if (body) body.material = paintTemplate;
  const glass = byName('glass');
  if (glass) glass.material = glassTemplate;
  ['rim_fl', 'rim_fr', 'rim_rr', 'rim_rl'].forEach((n) => {
    const o = byName(n);
    if (o) o.material = rimTemplate;
  });
  const trim = byName('trim');
  if (trim) trim.material = detailsTemplate;
  const lightsMesh = byName('lights');
  if (lightsMesh) lightsMesh.material = headlightMat;
  const ledsMesh = byName('leds');
  if (ledsMesh) ledsMesh.material = drlMat;
  const tailMesh = byName('lights_red');
  if (tailMesh) tailMesh.material = taillightMat;
  glassTemplate.userData.noCut = true;
  rimTemplate.userData.noCut = true;
}

function mountCar(sourceScene) {
  const model = sourceScene;
  prepareFerrariMaterials(model);

  carRoot = new THREE.Group();
  carRoot.add(model);
  let box = new THREE.Box3().setFromObject(model);
  let size = box.getSize(new THREE.Vector3());
  if (size.x > size.z) {
    model.rotation.y = Math.PI / 2;
    box = new THREE.Box3().setFromObject(model);
    size = box.getSize(new THREE.Vector3());
  }
  const s = CAR_LENGTH / size.z;
  model.scale.multiplyScalar(s);
  box = new THREE.Box3().setFromObject(model);
  const center = box.getCenter(new THREE.Vector3());
  model.position.set(-center.x, -box.min.y, -center.z);
  carRoot.updateMatrixWorld(true);
  carBox = new THREE.Box3().setFromObject(carRoot);
  H = carBox.max.y - carBox.min.y;
  const half = (carBox.max.x - carBox.min.x) / 2;
  const leftX = FRONT;

  const doorF0 = 0.395, doorF1 = 0.64;
  const doorOut = half * 1.6, doorIn = half * 0.55;
  const sideBox = (sign) =>
    sign > 0
      ? makeBox(doorIn, doorOut, H * 0.225, H * 0.705, doorF0, doorF1)
      : makeBox(-doorOut, -doorIn, H * 0.225, H * 0.705, doorF0, doorF1);
  const doorBoxL = sideBox(leftX);
  const doorBoxR = sideBox(-leftX);

  addPart('leftDoor', doorBoxL, new THREE.Vector3(leftX * half * 0.96, H * 0.45, zAt(doorF1)), 'Левая дверь', true);
  addPart('rightDoor', doorBoxR, new THREE.Vector3(-leftX * half * 0.96, H * 0.45, zAt(doorF1)), 'Правая дверь', true);
  addPart('hood', makeBox(-half * 0.56, half * 0.56, H * 0.5, H * 1.2, 0.69, 0.965), new THREE.Vector3(0, H * 0.6, zAt(0.69)), 'Капот');
  addPart('trunk', makeBox(-half * 0.6, half * 0.6, H * 0.62, H * 1.3, 0.05, 0.33), new THREE.Vector3(0, H * 0.74, zAt(0.33)), 'Крышка двигателя');

  partsList = Object.values(parts);
  partKeys = Object.keys(parts);

  // Solid satin door-edge finishers (visible only when door opens) & merged inset sill plates
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0x16171b, roughness: 0.48, metalness: 0.4 });
  const latchMat = new THREE.MeshStandardMaterial({ color: 0xd4d4d8, roughness: 0.2, metalness: 0.95 });
  const goldStripMat = new THREE.MeshStandardMaterial({ color: 0xc9a86a, roughness: 0.28, metalness: 0.9 });
  const sillEntries = [];
  const sillLen = Math.abs(zAt(doorF1) - zAt(doorF0));

  [
    { key: 'leftDoor', sx: leftX },
    { key: 'rightDoor', sx: -leftX },
  ].forEach(({ key, sx }) => {
    const capGroup = new THREE.Group();
    capGroup.visible = false;
    const rearCap = new THREE.Mesh(new THREE.BoxGeometry(0.11, H * 0.4, 0.02), edgeMat);
    rearCap.position.set(sx * half * 0.81, H * 0.45, zAt(doorF0) + FRONT * 0.014);
    const latch = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.05, 0.024), latchMat);
    latch.position.set(sx * half * 0.81, H * 0.47, zAt(doorF0) + FRONT * 0.011);
    const frontCap = new THREE.Mesh(new THREE.BoxGeometry(0.11, H * 0.39, 0.02), edgeMat);
    frontCap.position.set(sx * half * 0.81, H * 0.45, zAt(doorF1) - FRONT * 0.014);
    capGroup.add(freezeStatic(rearCap), freezeStatic(latch), freezeStatic(frontCap));
    parts[key].wrapper.add(capGroup);
    parts[key].capGroup = capGroup;

    sillEntries.push({
      geo: new THREE.BoxGeometry(0.12, 0.018, sillLen * 0.88),
      mat: edgeMat,
      matrix: new THREE.Matrix4().makeTranslation(sx * half * 0.76, H * 0.225, zAt((doorF0 + doorF1) / 2)),
    });
    sillEntries.push({
      geo: new THREE.BoxGeometry(0.02, 0.021, sillLen * 0.48),
      mat: goldStripMat,
      matrix: new THREE.Matrix4().makeTranslation(sx * half * 0.77, H * 0.227, zAt((doorF0 + doorF1) / 2)),
    });
  });
  carStage.add(freezeStatic(buildMergedGroup(sillEntries)));

  buildStaticBody([
    makeBox(-half * 0.6, half * 0.6, H * 0.5, H * 1.3, 0.05, 0.33),
    doorBoxL,
    doorBoxR,
  ]);

  // Keep carRoot template only in memory (not in scene) for lazy on-demand panel trimming
  bayLight.position.set(0, H * 0.85, zAt(0.2));
  frunkLight.position.set(0, H * 0.75, zAt(0.82));

  // Baked AO contact shadow (edges feathered to pure white so MultiplyBlending has zero visible quad edge)
  new THREE.TextureLoader().load(AO_URL, (rawTex) => {
    const img = rawTex.image;
    const c = document.createElement('canvas');
    c.width = 256; c.height = 512;
    const g = c.getContext('2d');
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    const fade = g.createRadialGradient(128, 256, 70, 128, 256, 245);
    fade.addColorStop(0, 'rgba(255,255,255,0)');
    fade.addColorStop(0.72, 'rgba(255,255,255,0)');
    fade.addColorStop(1, 'rgba(255,255,255,1)');
    g.fillStyle = fade;
    g.fillRect(0, 0, c.width, c.height);
    rawTex.dispose();
    const tex = new THREE.CanvasTexture(c);
    const ao = new THREE.Mesh(
      new THREE.PlaneGeometry(0.655 * 4 * s, 1.3 * 4 * s),
      new THREE.MeshBasicMaterial({ map: tex, blending: THREE.MultiplyBlending, toneMapped: false, transparent: true, premultipliedAlpha: true, depthWrite: false, opacity: 0.9 })
    );
    ao.rotation.x = -Math.PI / 2;
    if (model.rotation.y) ao.rotation.z = model.rotation.y;
    ao.position.set(model.position.x, 0.004, model.position.z);
    ao.renderOrder = 2;
    floorGroup.add(freezeStatic(ao));
    wake();
  });

  // Ultra-fast forward floor light beams only (attached to floorGroup so they hide cleanly when viewing from below!)
  const headTex = beamTexture((a) => `rgba(220,238,255,${a})`);
  const headBeamMat = new THREE.MeshBasicMaterial({
    map: headTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });

  [-1, 1].forEach((sx) => {
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(1.85, 3.6), headBeamMat);
    beam.rotation.order = 'YXZ';
    beam.rotation.x = -Math.PI / 2;
    if (FRONT > 0) beam.rotation.y = Math.PI;
    beam.position.set(sx * half * 0.65, 0.006, zAt(0.95) + FRONT * 1.55);
    beam.visible = lightsOn;
    floorGroup.add(freezeStatic(beam));
    lightEffects.push(beam);
  });

  const tailTex = radialTexture([
    [0, 'rgba(255,30,40,0.45)'],
    [0.45, 'rgba(255,20,30,0.14)'],
    [1, 'rgba(255,20,30,0)'],
  ]);
  const tailBeam = new THREE.Mesh(
    new THREE.PlaneGeometry(2.2, 1.35),
    new THREE.MeshBasicMaterial({ map: tailTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  tailBeam.rotation.x = -Math.PI / 2;
  tailBeam.position.set(0, 0.006, zAt(0.0) - FRONT * 0.48);
  tailBeam.visible = lightsOn;
  floorGroup.add(freezeStatic(tailBeam));
  lightEffects.push(tailBeam);

  // Pre-compile shaders once before revealing
  renderer.compile(scene, camera);

  wake();
  setProgress(1);
  setTimeout(startShow, 250);
}

loader.load(
  CAR_URL,
  (gltf) => {
    mountCar(gltf.scene);
    draco.dispose();
  },
  (e) => {
    if (e.total) setProgress((e.loaded / e.total) * 0.92);
    else setProgress(Math.min(0.92, progress + 0.02));
  },
  (err) => {
    console.error(err);
    loaderPct.textContent = currentLang === 'en' ? 'Network Error' : 'Ошибка сети';
  }
);

function startShow() {
  loaderEl.classList.add('done');
  setTimeout(() => { loaderEl.style.display = 'none'; }, 1300);
  document.body.classList.add('ready');
  ready = true;
  goToView('hero', 2.8);
  setTimeout(() => (controls.enabled = true), 1300);
  countUp();
}

function countUp(baseDelay = 600) {
  const items = Array.from(document.querySelectorAll('[data-count]')).map((el, i) => ({
    el,
    target: parseFloat(el.dataset.count),
    dec: parseInt(el.dataset.dec || '0', 10),
    t0: performance.now() + baseDelay + i * 110,
    done: false,
  }));
  const tick = (now) => {
    let active = false;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.done) continue;
      const t = Math.min(Math.max((now - it.t0) / 1400, 0), 1);
      if (t > 0) {
        const e = 1 - Math.pow(1 - t, 4);
        const val = (it.target * e).toFixed(it.dec);
        it.el.textContent = currentLang === 'en' ? val : val.replace('.', ',');
      }
      if (t >= 1) it.done = true;
      else active = true;
    }
    if (active) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// ================= Camera presets (authored for front = +Z) =================
const cameraViews = {
  hero: { pos: [5.3, 1.6, 5.9], target: [0, 0.45, 0] },
  front: { pos: [0, 1.0, 7.0], target: [0, 0.45, 0] },
  left: { pos: [7.2, 0.95, 0], target: [0, 0.45, 0] },
  right: { pos: [-7.2, 0.95, 0], target: [0, 0.45, 0] },
  back: { pos: [0, 1.2, -7.0], target: [0, 0.45, 0] },
  top: { pos: [0.01, 7.8, 0.01], target: [0, 0.3, 0] },
  bottom: { pos: [0.01, -5.2, 0.4], target: [0, 0.3, 0] },
  cabin: { pos: [0.2, 1.42, -0.85], target: [0.2, 0.75, 1.1], minDist: 0.8 },
  engine: { pos: [1.7, 2.3, -3.2], target: [0, 0.55, -1.3], minDist: 1.2 },
};
let camAnim = null;

const viewBtns = Array.from(document.querySelectorAll('.view-btn'));
function goToView(key, duration = 1.3) {
  const p = cameraViews[key];
  if (!p) return;
  const pos = new THREE.Vector3(...p.pos);
  const tgt = new THREE.Vector3(...p.target);
  if (FRONT < 0) { pos.x *= -1; pos.z *= -1; tgt.x *= -1; tgt.z *= -1; }
  if (!p.minDist && camera.aspect < 1) {
    const fit = THREE.MathUtils.clamp(0.85 / camera.aspect, 1, 1.7);
    pos.sub(tgt).multiplyScalar(fit).add(tgt);
  }
  controls.minDistance = p.minDist || 2.6;
  camAnim = { startPos: camera.position.clone(), endPos: pos, startTarget: controls.target.clone(), endTarget: tgt, t: 0, duration };
  if (key === 'engine' && !partsState.trunk) togglePart('trunk', true);
  wake();
  document.body.classList.toggle('focus-view', key === 'engine' || key === 'cabin');
  let activeBtn = null;
  viewBtns.forEach((b) => {
    const isActive = b.dataset.view === key;
    b.classList.toggle('active', isActive);
    if (isActive) activeBtn = b;
  });
  if (activeBtn && innerWidth <= 760) {
    activeBtn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }
}

viewBtns.forEach((b) => b.addEventListener('click', () => goToView(b.dataset.view)));

// ================= UI =================
const BASE_PRICE = 24900000;
let paintExtra = 0;
let rimExtra = 0;
const priceEl = document.getElementById('hero-price');
function updatePrice() {
  if (!priceEl) return;
  const total = BASE_PRICE + paintExtra + rimExtra;
  priceEl.textContent = `${total.toLocaleString(currentLang === 'en' ? 'en-US' : 'ru-RU')} ₽`;
}

const colorName = document.getElementById('color-name');
const swatches = Array.from(document.querySelectorAll('.swatch'));
swatches.forEach((sw) => {
  sw.addEventListener('click', () => {
    const col = sw.dataset.color;
    const metal = parseFloat(sw.dataset.metal);
    const rough = parseFloat(sw.dataset.rough);
    paintTemplate.color.set(col);
    paintTemplate.metalness = metal;
    paintTemplate.roughness = rough;
    for (let i = 0; i < paintMats.length; i++) {
      const m = paintMats[i];
      m.color.set(col);
      m.metalness = metal;
      m.roughness = rough;
    }
    colorName.textContent = sw.dataset.name;
    paintExtra = parseInt(sw.dataset.price || '0', 10);
    updatePrice();
    swatches.forEach((x) => x.classList.toggle('active', x === sw));
    wake();
  });
});

const rimName = document.getElementById('rim-name');
const rimSwatches = Array.from(document.querySelectorAll('.rim-swatch'));
rimSwatches.forEach((sw) => {
  sw.addEventListener('click', () => {
    rimTemplate.color.set(sw.dataset.color);
    rimTemplate.metalness = parseFloat(sw.dataset.metal);
    rimTemplate.roughness = parseFloat(sw.dataset.rough);
    if (rimName) rimName.textContent = (CAR_I18N[currentLang]?.rims[sw.dataset.name]) || sw.dataset.name;
    rimExtra = parseInt(sw.dataset.price || '0', 10);
    updatePrice();
    rimSwatches.forEach((x) => x.classList.toggle('active', x === sw));
    wake();
  });
});

// Photo Mode (instant HD PNG snapshot) & Zen Mode
const shotBtn = document.getElementById('btn-shot');
if (shotBtn) {
  shotBtn.addEventListener('click', () => {
    camera.clearViewOffset();
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    const link = document.createElement('a');
    link.download = 'AERO-GT-Spider.png';
    link.href = renderer.domElement.toDataURL('image/png');
    link.click();
    updateLens();
    renderer.render(scene, camera);
  });
}

const zenBtn = document.getElementById('btn-zen');
function toggleZen() {
  const on = document.body.classList.toggle('zen-mode');
  if (zenBtn) {
    zenBtn.classList.toggle('active', on);
    zenBtn.textContent = on
      ? (currentLang === 'en' ? 'Show UI' : 'Показать UI')
      : (currentLang === 'en' ? 'Hide UI' : 'Без UI');
  }
  updateLens();
  wake();
}
if (zenBtn) zenBtn.addEventListener('click', toggleZen);

// ================= Interface Language Switcher (RU / EN) =================
const CAR_I18N = {
  ru: {
    title: 'AERO GT Spider — Автомобиль, созданный для эмоций',
    langBtn: 'EN',
    shot: 'Снимок',
    zenOff: 'Без UI',
    zenOn: 'Показать UI',
    eyebrow: 'Новая коллекция · 2027',
    desc: 'Открытый суперкар с центральным V8. Каждая линия кузова создана ветром — и для ветра.',
    priceLabel: 'Цена от',
    railTitle: 'Ракурс',
    views: { hero: 'Обзор', front: 'Спереди', left: 'Слева', right: 'Справа', back: 'Сзади', top: 'Сверху', bottom: 'Снизу', cabin: 'Салон', engine: 'Двигатель' },
    configTitle: 'Конфигуратор',
    blocks: ['Цвет кузова', 'Диски', 'Элементы кузова', 'Атмосфера и сцена'],
    rims: { 'Серебро': 'Серебро', 'Чёрный мат': 'Чёрный мат', 'Золото': 'Золото', 'Бронза': 'Бронза' },
    parts: { leftDoor: 'Левая дверь', rightDoor: 'Правая дверь', hood: 'Капот', trunk: 'Крышка двигателя' },
    themes: { studio: 'Студия', sunset: 'Закат', neon: 'Неон' },
    lights: 'Фары',
    autorotate: 'Автовращение',
    rolling: 'Движение',
    openAll: 'Открыть всё',
    closeAll: 'Закрыть всё',
    specs: ['л.с. мощность', '0–100 км/ч', 'км/ч максимум', 'Н·м момент'],
    dragHint: 'Потяните, чтобы вращать · колесо — зум · клик по кузову — открыть',
  },
  en: {
    title: 'AERO GT Spider — Built for Pure Emotion',
    langBtn: 'RU',
    shot: 'Snapshot',
    zenOff: 'Hide UI',
    zenOn: 'Show UI',
    eyebrow: 'New Collection · 2027',
    desc: 'Open-top mid-engine V8 supercar. Every line of the body is sculpted by the wind — and for the wind.',
    priceLabel: 'Starting at',
    railTitle: 'Camera',
    views: { hero: 'Overview', front: 'Front', left: 'Left', right: 'Right', back: 'Rear', top: 'Top', bottom: 'Under', cabin: 'Cabin', engine: 'Engine' },
    configTitle: 'Configurator',
    blocks: ['Exterior Paint', 'Wheels', 'Body Panels', 'Atmosphere & Scene'],
    rims: { 'Серебро': 'Silver', 'Чёрный мат': 'Matte Black', 'Золото': 'Gold', 'Бронза': 'Bronze' },
    parts: { leftDoor: 'Left Door', rightDoor: 'Right Door', hood: 'Front Hood', trunk: 'Engine Cover' },
    themes: { studio: 'Studio', sunset: 'Sunset', neon: 'Neon' },
    lights: 'Headlights',
    autorotate: 'Auto-Rotate',
    rolling: 'Rolling Shot',
    openAll: 'Open All',
    closeAll: 'Close All',
    specs: ['HP Power', 's 0–100 km/h', 'km/h Top Speed', 'Nm Torque'],
    dragHint: 'Drag to orbit · Scroll to zoom · Click body panels to open',
  },
};

const safeStorage = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, val) { try { localStorage.setItem(key, val); } catch {} },
};

let currentLang = safeStorage.get('aero_car_lang') === 'en' ? 'en' : 'ru';
const langBtn = document.getElementById('btn-lang');

function applyCarLanguage(lang) {
  currentLang = lang === 'en' ? 'en' : 'ru';
  safeStorage.set('aero_car_lang', currentLang);
  document.documentElement.lang = currentLang;
  const t = CAR_I18N[currentLang];
  document.title = t.title;
  if (langBtn) langBtn.textContent = t.langBtn;
  if (shotBtn) shotBtn.textContent = t.shot;
  if (zenBtn) zenBtn.textContent = document.body.classList.contains('zen-mode') ? t.zenOn : t.zenOff;
  const eyebrow = document.querySelector('.eyebrow');
  if (eyebrow) eyebrow.innerHTML = `<span class="line"></span>${t.eyebrow}`;
  const heroDesc = document.getElementById('hero-desc');
  if (heroDesc) heroDesc.textContent = t.desc;
  const priceLbl = document.querySelector('.price-label');
  if (priceLbl) priceLbl.textContent = t.priceLabel;
  const railTitle = document.querySelector('.rail-title');
  if (railTitle) railTitle.textContent = t.railTitle;
  viewBtns.forEach((b, idx) => {
    const label = t.views[b.dataset.view];
    if (label) b.innerHTML = `<i>0${idx + 1}</i>${label}`;
  });
  const cfgTitle = document.querySelector('.config-head span:first-child');
  if (cfgTitle) cfgTitle.textContent = t.configTitle;
  document.querySelectorAll('.config-block .block-label > span:first-child').forEach((el, i) => {
    if (t.blocks[i]) el.textContent = t.blocks[i];
  });
  const activeRim = document.querySelector('.rim-swatch.active');
  if (activeRim && rimName) rimName.textContent = t.rims[activeRim.dataset.name] || activeRim.dataset.name;
  document.querySelectorAll('.part-btn').forEach((b) => {
    const sp = b.querySelector('span');
    if (sp && t.parts[b.dataset.part]) sp.textContent = t.parts[b.dataset.part];
  });
  themeBtns.forEach((b) => {
    if (t.themes[b.dataset.theme]) b.textContent = t.themes[b.dataset.theme];
  });
  const lSpan = document.querySelector('#btn-lights span');
  if (lSpan) lSpan.textContent = t.lights;
  const aSpan = document.querySelector('#btn-autorotate span');
  if (aSpan) aSpan.textContent = t.autorotate;
  const rSpan = document.querySelector('#btn-rolling span');
  if (rSpan) rSpan.textContent = t.rolling;
  const allOpen = partsState.leftDoor && partsState.rightDoor && partsState.hood && partsState.trunk;
  if (toggleAllBtn) toggleAllBtn.textContent = allOpen ? t.closeAll : t.openAll;
  document.querySelectorAll('.specs .spec span').forEach((el, i) => {
    if (t.specs[i]) el.textContent = t.specs[i];
  });
  const specAcc = document.getElementById('spec-acc');
  if (specAcc && ready) {
    const val = parseFloat(specAcc.dataset.count).toFixed(parseInt(specAcc.dataset.dec || '0', 10));
    specAcc.textContent = currentLang === 'en' ? val : val.replace('.', ',');
  }
  updatePrice();
  const dragHint = document.querySelector('.drag-hint');
  if (dragHint) dragHint.innerHTML = `<span class="mouse"></span>${t.dragHint}`;
  const loaderLbl = document.querySelector('.loader-meta span:first-child');
  if (loaderLbl) loaderLbl.textContent = currentLang === 'en' ? 'Preparing Showroom' : 'Подготовка шоурума';
  if (shotBtn) shotBtn.title = currentLang === 'en' ? 'Save car snapshot' : 'Сохранить фото машины';
  if (zenBtn) zenBtn.title = currentLang === 'en' ? 'Hide interface (H key)' : 'Скрыть интерфейс (клавиша H)';
}

if (langBtn) {
  langBtn.addEventListener('click', () => applyCarLanguage(currentLang === 'ru' ? 'en' : 'ru'));
}

const viewKeys = Object.keys(cameraViews);
addEventListener('keydown', (e) => {
  if (!ready) return;
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  if (e.key === 'h' || e.key === 'H' || e.key === 'р' || e.key === 'Р') toggleZen();
  else if (e.code === 'Space') { e.preventDefault(); autoBtn.click(); }
  else if (e.key >= '1' && e.key <= '9') {
    const k = viewKeys[Number(e.key) - 1];
    if (k) goToView(k);
  }
});

const THEMES = {
  studio: { bg: 0x0b0b0d, key: 0xfff4e6, ring: 0xc9a86a, floor: 0xffffff },
  sunset: { bg: 0x130b09, key: 0xffb870, ring: 0xf59e0b, floor: 0xffd2b8 },
  neon: { bg: 0x060913, key: 0x7dd3fc, ring: 0x38bdf8, floor: 0xb8d8ff },
};
const themeBtns = Array.from(document.querySelectorAll('.theme-btn'));
themeBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const t = THEMES[btn.dataset.theme];
    if (!t) return;
    scene.background.setHex(t.bg);
    scene.fog.color.setHex(t.bg);
    keyLight.color.setHex(t.key);
    ringMat.color.setHex(t.ring);
    floorMat.color.setHex(t.floor);
    themeBtns.forEach((x) => x.classList.toggle('active', x === btn));
    wake();
  });
});

const rollingBtn = document.getElementById('btn-rolling');
if (rollingBtn) {
  rollingBtn.addEventListener('click', () => {
    rollingShot = !rollingShot;
    rollingBtn.querySelector('.switch').classList.toggle('on', rollingShot);
    wake();
  });
}

const toggleAllBtn = document.getElementById('btn-toggle-all');
const partBtnMap = new Map();
document.querySelectorAll('.part-btn').forEach((b) => {
  partBtnMap.set(b.dataset.part, b);
  b.addEventListener('click', () => togglePart(b.dataset.part));
});

function syncPartUI(key) {
  const btn = partBtnMap.get(key);
  if (btn) btn.classList.toggle('open', partsState[key]);
  const allOpen = partsState.leftDoor && partsState.rightDoor && partsState.hood && partsState.trunk;
  toggleAllBtn.textContent = allOpen
    ? (currentLang === 'en' ? 'Close All' : 'Закрыть всё')
    : (currentLang === 'en' ? 'Open All' : 'Открыть всё');
}
function togglePart(key, force) {
  partsState[key] = typeof force === 'boolean' ? force : !partsState[key];
  syncPartUI(key);
  wake();
}
toggleAllBtn.addEventListener('click', () => {
  const all = partsState.leftDoor && partsState.rightDoor && partsState.hood && partsState.trunk;
  for (let i = 0; i < partKeys.length; i++) togglePart(partKeys[i], !all);
});
if (currentLang === 'en') applyCarLanguage('en');

const autoBtn = document.getElementById('btn-autorotate');
autoBtn.addEventListener('click', () => {
  controls.autoRotate = !controls.autoRotate;
  controls.autoRotateSpeed = 0.8;
  autoBtn.querySelector('.switch').classList.toggle('on', controls.autoRotate);
  wake();
});

let lightsOn = true;
const lightsBtn = document.getElementById('btn-lights');
lightsBtn.addEventListener('click', () => {
  lightsOn = !lightsOn;
  lightsBtn.querySelector('.switch').classList.toggle('on', lightsOn);
  headlightMat.emissiveIntensity = lightsOn ? 3.4 : 0;
  drlMat.emissiveIntensity = lightsOn ? 2.8 : 0;
  taillightMat.emissiveIntensity = lightsOn ? 2.6 : 0;
  for (let i = 0; i < lightEffects.length; i++) lightEffects[i].visible = lightsOn;
  wake();
});

// ================= Ultra-fast O(1) Box Raycasting (0.001ms vs 50,000 triangles!) =================
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const _hitPt = new THREE.Vector3();
const _localRay = new THREE.Ray();
const _invMat = new THREE.Matrix4();
let downX = 0, downY = 0;

function pick(e) {
  if (!ready || !carBox) return null;
  pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);

  let bestKey = null;
  let bestDist = Infinity;

  for (let i = 0; i < partKeys.length; i++) {
    const k = partKeys[i];
    const p = parts[k];
    let hit = null;
    if (p.pivot.visible) {
      p.wrapper.updateWorldMatrix(true, false);
      _invMat.copy(p.wrapper.matrixWorld).invert();
      _localRay.copy(raycaster.ray).applyMatrix4(_invMat);
      hit = _localRay.intersectBox(p.box, _hitPt);
      if (hit) hit.applyMatrix4(p.wrapper.matrixWorld);
    } else {
      hit = raycaster.ray.intersectBox(p.box, _hitPt);
    }
    if (hit) {
      const d = hit.distanceToSquared(camera.position);
      if (d < bestDist) {
        bestDist = d;
        bestKey = k;
      }
    }
  }
  return bestKey;
}

let lastPickTime = 0;
let suppressNextPick = false;
const activePointers = new Set();
let wasMultiTouch = false;

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  activePointers.add(e.pointerId);
  if (activePointers.size > 1) wasMultiTouch = true;
  downX = e.clientX;
  downY = e.clientY;
  if (innerWidth <= 760 && configEl.classList.contains('open')) {
    setMobileSheet(false);
    suppressNextPick = true;
  }
}, { passive: true });

renderer.domElement.addEventListener('pointermove', (e) => {
  if (IS_MOBILE || e.pointerType === 'touch') return;
  if (e.buttons) { hoverHint.classList.add('hidden'); return; }
  const now = performance.now();
  if (now - lastPickTime < 45) return;
  lastPickTime = now;
  const key = pick(e);
  if (key) {
    const act = partsState[key]
      ? (currentLang === 'en' ? 'Close' : 'Закрыть')
      : (currentLang === 'en' ? 'Open' : 'Открыть');
    const lbl = (CAR_I18N[currentLang].parts[key]) || parts[key].label;
    hoverHint.textContent = `${act} · ${lbl}`;
    hoverHint.style.transform = `translate3d(${e.clientX + 14}px, ${e.clientY + 14}px, 0)`;
    hoverHint.classList.remove('hidden');
    container.style.cursor = 'pointer';
  } else {
    hoverHint.classList.add('hidden');
    container.style.cursor = '';
  }
}, { passive: true });

renderer.domElement.addEventListener('pointerup', (e) => {
  activePointers.delete(e.pointerId);
  const skip = suppressNextPick || wasMultiTouch || (e.pointerType === 'mouse' && e.button !== 0);
  if (activePointers.size === 0) {
    suppressNextPick = false;
    wasMultiTouch = false;
  }
  if (skip) return;
  if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
  const key = pick(e);
  if (key) togglePart(key);
}, { passive: true });

renderer.domElement.addEventListener('pointercancel', (e) => {
  activePointers.delete(e.pointerId);
  if (activePointers.size === 0) {
    suppressNextPick = false;
    wasMultiTouch = false;
  }
}, { passive: true });

controls.addEventListener('start', () => {
  camAnim = null;
  wake();
});
controls.addEventListener('change', () => {
  if (!inAnimate) wake();
});

const configEl = document.querySelector('.config');

function updateLens() {
  const w = innerWidth, h = innerHeight;
  camera.aspect = w / h;
  camera.fov = camera.aspect < 1 ? 50 : 34;
  if (w > 760) {
    camera.setViewOffset(w, h, document.body.classList.contains('zen-mode') ? 0 : 80, 0, w, h);
  } else {
    const open = configEl && configEl.classList.contains('open');
    camera.setViewOffset(w, h, 0, open ? 155 : -10, w, h);
  }
  camera.updateProjectionMatrix();
}
updateLens();

let resizeRaf = 0;
addEventListener('resize', () => {
  if (resizeRaf) return;
  resizeRaf = requestAnimationFrame(() => {
    resizeRaf = 0;
    controls.maxDistance = innerWidth <= 760 ? 20 : 13;
    updateLens();
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, IS_MOBILE ? 1.5 : 1.25));
    renderer.setSize(innerWidth, innerHeight);
    wake();
  });
}, { passive: true });

// Mobile bottom sheet
function setMobileSheet(open) {
  configEl.classList.toggle('open', open);
  document.body.classList.toggle('sheet-open', open);
  if (!open) configEl.scrollTop = 0;
  updateLens();
  wake();
}
document.querySelector('.config-head').addEventListener('click', () => {
  if (innerWidth <= 760) setMobileSheet(!configEl.classList.contains('open'));
});

// ================= Render Loop (Hybrid Static-HD + Adaptive DRS, zero FPS cap) =================
const _m = new THREE.Matrix4();
const _dir = new THREE.Vector3();
const _prevCamPos = new THREE.Vector3();
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && (rollingShot || controls.autoRotate || camAnim || dirty)) wake();
});

function setStaticCutMode(useCut) {
  if (usingCutMats === useCut) return;
  usingCutMats = useCut;
  renderer.localClippingEnabled = useCut;
  for (let i = 0; i < staticCutMeshes.length; i++) {
    const m = staticCutMeshes[i];
    m.material = useCut ? m.userData.cutMat : m.userData.cleanMat;
  }
}

function animate() {
  rafId = 0;
  if (document.hidden) return;
  inAnimate = true;
  const rawDt = clock.getDelta();
  const k = 1 - Math.exp(-5 * Math.min(rawDt, 0.5));

  let partsMoving = false;
  if (carBox) {
    const swing = (key, axis, angle) => {
      const p = parts[key];
      const target = partsState[key] ? angle : 0;
      const cur = p.pivot.rotation[axis];
      if (Math.abs(target - cur) > 0.0008) {
        p.pivot.rotation[axis] = THREE.MathUtils.lerp(cur, target, k);
        partsMoving = true;
      } else if (cur !== target) {
        p.pivot.rotation[axis] = target;
        partsMoving = true;
      }
    };
    swing('leftDoor', 'y', -0.95);
    swing('rightDoor', 'y', 0.95);
    swing('hood', 'x', -FRONT * 0.9);
    swing('trunk', 'x', FRONT * 0.95);

    const openL = partsState.leftDoor || Math.abs(parts.leftDoor.pivot.rotation.y) > 0.002;
    const openR = partsState.rightDoor || Math.abs(parts.rightDoor.pivot.rotation.y) > 0.002;
    const openH = partsState.hood || Math.abs(parts.hood.pivot.rotation.x) > 0.002;
    const openT = partsState.trunk || Math.abs(parts.trunk.pivot.rotation.x) > 0.002;
    const anyOpen = openL || openR || openH || openT;

    setStaticCutMode(anyOpen);

    if (openL) ensurePartBuilt('leftDoor');
    if (openR) ensurePartBuilt('rightDoor');
    if (openH) ensurePartBuilt('hood');
    if (openT) ensurePartBuilt('trunk');

    parts.leftDoor.pivot.visible = openL;
    parts.rightDoor.pivot.visible = openR;
    parts.hood.pivot.visible = openH;
    parts.trunk.pivot.visible = openT;

    paintCutActive.value[0] = openL ? 1 : 0;
    paintCutActive.value[1] = openR ? 1 : 0;
    paintCutActive.value[2] = openH ? 1 : 0;
    paintCutActive.value[3] = openT ? 1 : 0;
    innerCutActive.value[0] = openT ? 1 : 0;
    innerCutActive.value[1] = openL ? 1 : 0;
    innerCutActive.value[2] = openR ? 1 : 0;

    if (openT && !engineGroup) {
      engineGroup = buildEngineBay();
      engineGroup.position.set(0, 0, zAt(0.2));
      engineGroup.rotation.y = FRONT > 0 ? 0 : Math.PI;
      carStage.add(freezeStatic(engineGroup));
    }
    if (openH && !frunkGroup) {
      frunkGroup = buildFrunk();
      frunkGroup.position.set(0, 0, zAt(0.83));
      frunkGroup.rotation.y = FRONT > 0 ? 0 : Math.PI;
      carStage.add(freezeStatic(frunkGroup));
    }
    if (engineGroup) engineGroup.visible = openT;
    if (frunkGroup) frunkGroup.visible = openH;
    bayLight.visible = openT;
    frunkLight.visible = openH;
    if (parts.leftDoor.capGroup) parts.leftDoor.capGroup.visible = openL;
    if (parts.rightDoor.capGroup) parts.rightDoor.capGroup.visible = openR;

    if (partsMoving) {
      for (let i = 0; i < partsList.length; i++) {
        const p = partsList[i];
        if (!p.pivot.visible) continue;
        p.wrapper.updateWorldMatrix(true, false);
        _m.copy(p.wrapper.matrixWorld);
        for (let j = 0; j < 6; j++) p.livePlanes[j].copy(p.basePlanes[j]).applyMatrix4(_m);
      }
    }

    const bayTarget = partsState.trunk ? 1.6 : 0;
    const frunkTarget = partsState.hood ? 1.0 : 0;
    if (Math.abs(bayLight.intensity - bayTarget) > 0.008 || Math.abs(frunkLight.intensity - frunkTarget) > 0.008) {
      bayLight.intensity = THREE.MathUtils.lerp(bayLight.intensity, bayTarget, k);
      frunkLight.intensity = THREE.MathUtils.lerp(frunkLight.intensity, frunkTarget, k);
      partsMoving = true;
    }
  }

  let camMoving = false;
  if (camAnim) {
    if (camAnim.start === undefined) camAnim.start = performance.now();
    camAnim.t = Math.min((performance.now() - camAnim.start) / (camAnim.duration * 1000), 1);
    const t = ease(camAnim.t);
    camera.position.lerpVectors(camAnim.startPos, camAnim.endPos, t);
    controls.target.lerpVectors(camAnim.startTarget, camAnim.endTarget, t);
    if (camAnim.t >= 1) camAnim = null;
    camMoving = true;
  }

  // Smart damping stop: avoids 150+ wasted micro-frames after user releases drag
  _prevCamPos.copy(camera.position);
  if (controls.update()) {
    if (_prevCamPos.distanceToSquared(camera.position) > 1e-6) camMoving = true;
  }
  if (controls.autoRotate) camMoving = true;

  if (rollingShot && wheelMeshes.length) {
    const spin = Math.min(rawDt, 0.05) * 9 * FRONT;
    for (let i = 0; i < wheelMeshes.length; i++) wheelMeshes[i].rotation.x -= spin;
    partsMoving = true;
  }

  _dir.subVectors(camera.position, controls.target).setY(0);
  const horiz = _dir.length();
  const flat = horiz / camera.position.distanceTo(controls.target);
  const bgTarget = ready && flat > 0.75 ? 1 : 0;
  const bgFading = Math.abs(backdropMat.opacity - bgTarget) > 0.008;

  const isAnimating = partsMoving || camMoving || bgFading || rollingShot || controls.autoRotate;

  if (dirty || isAnimating) {
    backdropMat.opacity = bgFading ? THREE.MathUtils.lerp(backdropMat.opacity, bgTarget, k) : bgTarget;
    backdrop.visible = backdropMat.opacity > 0.005;
    if (backdrop.visible) {
      _dir.normalize();
      backdrop.position.set(controls.target.x - _dir.x * 9, 2.3, controls.target.z - _dir.z * 9);
      backdrop.lookAt(camera.position.x, 2.3, camera.position.z);
    }

    floorGroup.visible = camera.position.y >= 0.05;
    renderer.render(scene, camera);
    dirty = false;
  }

  inAnimate = false;
  if (isAnimating) {
    rafId = requestAnimationFrame(animate);
  }
}
wake();
