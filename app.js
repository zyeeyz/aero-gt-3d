import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const AO_URL = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/models/gltf/ferrari_ao.png';
const DRACO_URL = 'https://www.gstatic.com/draco/versioned/decoders/1.5.7/';
const CAR_LENGTH = 4.5;
const BG = 0x0b0b0d;

const CARS = {
  ferrari: {
    title: 'AERO GT',
    sub: 'Spider',
    desc: 'Открытый суперкар с центральным V8. Каждая линия кузова создана ветром — и для ветра.',
    price: '24 900 000 ₽',
    specs: [570, 3.4, 320, 540],
    url: 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/models/gltf/ferrari.glb',
    ao: AO_URL,
    front: -1,
    isFerrari: true,
  },
};

const urlFront = new URLSearchParams(location.search).get('front');
let FRONT = urlFront ? Math.sign(Number(urlFront)) || -1 : -1;

const container = document.getElementById('canvas-container');
const hoverHint = document.getElementById('hover-hint');
const loaderBar = document.getElementById('loader-bar');
const loaderPct = document.getElementById('loader-pct');

// ================= Renderer / Scene =================
const scene = new THREE.Scene();
scene.background = new THREE.Color(BG);
scene.fog = new THREE.Fog(BG, 9, 22);

const IS_MOBILE = matchMedia('(max-width: 760px), (pointer: coarse)').matches;

const camera = new THREE.PerspectiveCamera(34, innerWidth / innerHeight, 0.05, 100);
camera.position.set(-9, 1.4, 9);

const renderer = new THREE.WebGLRenderer({
  antialias: !IS_MOBILE,
  powerPreference: 'default',
});
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, IS_MOBILE ? 1.25 : 1.5));
renderer.shadowMap.enabled = !IS_MOBILE;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
renderer.localClippingEnabled = true;
container.appendChild(renderer.domElement);

const pmrem = new THREE.PMREMGenerator(renderer);
const roomEnv = new RoomEnvironment();
scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
scene.environmentIntensity = 0.9;
roomEnv.dispose();
pmrem.dispose();

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.minDistance = 2.6;
controls.maxDistance = 12;
controls.minPolarAngle = 0.03;
controls.maxPolarAngle = Math.PI - 0.03;
controls.enablePan = false;
controls.target.set(0, 0.5, 0);
controls.enabled = false;

// ================= Lights =================
scene.add(new THREE.HemisphereLight(0xffffff, 0x1a1a1f, 0.25));
const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.4);
keyLight.position.set(4, 9, 4);
keyLight.castShadow = !IS_MOBILE;
keyLight.shadow.mapSize.set(1024, 1024);
Object.assign(keyLight.shadow.camera, { near: 1, far: 25, left: -4, right: 4, top: 4, bottom: -4 });
keyLight.shadow.bias = -0.0004;
scene.add(keyLight);
const rimLight = new THREE.DirectionalLight(0xc9d8ff, 0.9);
rimLight.position.set(-5, 3, -6);
scene.add(rimLight);
const bayLight = new THREE.PointLight(0xffe2b0, 0, 2.2, 1.6);
scene.add(bayLight);
const frunkLight = new THREE.PointLight(0xffe2b0, 0, 1.6, 1.6);
scene.add(frunkLight);

// ================= Floor (mirror + matte overlay) =================
const floorGroup = new THREE.Group();
scene.add(floorGroup);

const MIRROR_RES = 0.25;
const mirror = IS_MOBILE
  ? null
  : new Reflector(new THREE.CircleGeometry(14, 64), {
      clipBias: 0.003,
      textureWidth: Math.round(innerWidth * MIRROR_RES),
      textureHeight: Math.round(innerHeight * MIRROR_RES),
      color: 0x8a8a8a,
      multisample: 0,
    });
if (mirror) {
  mirror.rotation.x = -Math.PI / 2;
  floorGroup.add(mirror);
} else {
  const mobileFloor = new THREE.Mesh(
    new THREE.CircleGeometry(14, 48),
    new THREE.MeshStandardMaterial({ color: 0x101115, roughness: 0.24, metalness: 0.78, envMapIntensity: 0.85 })
  );
  mobileFloor.rotation.x = -Math.PI / 2;
  mobileFloor.receiveShadow = true;
  floorGroup.add(mobileFloor);
}

function radialTexture(stops, size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, col]) => grad.addColorStop(o, col));
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

const overlayMat = new THREE.MeshBasicMaterial({
  color: BG,
  transparent: true,
  alphaMap: radialTexture([[0, '#c8c8c8'], [0.25, '#d2d2d2'], [0.6, '#f2f2f2'], [1, '#ffffff']]),
});
const overlay = new THREE.Mesh(new THREE.CircleGeometry(14, 64), overlayMat);
overlay.rotation.x = -Math.PI / 2;
overlay.position.y = 0.001;
floorGroup.add(overlay);

// Thin champagne ring + soft spotlight pool
const ringMat = new THREE.MeshBasicMaterial({ color: 0xc9a86a, transparent: true, opacity: 0.35, side: THREE.DoubleSide });
const ring = new THREE.Mesh(new THREE.RingGeometry(3.45, 3.46, 160), ringMat);
ring.rotation.x = -Math.PI / 2;
ring.position.y = 0.003;
floorGroup.add(ring);

const poolMat = new THREE.MeshBasicMaterial({
  map: radialTexture([[0, 'rgba(255,240,215,0.10)'], [0.5, 'rgba(255,240,215,0.04)'], [1, 'rgba(255,240,215,0)']]),
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
});
const pool = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), poolMat);
pool.rotation.x = -Math.PI / 2;
pool.position.y = 0.002;
floorGroup.add(pool);

// ================= Giant backdrop word (always behind the car) =================
const backdropMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, opacity: 0 });
const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(22, 5.5), backdropMat);
backdrop.renderOrder = -1;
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
const carCache = new Map();
let activeCarId = 'ferrari';
let loadToken = 0;

const partsState = { leftDoor: false, rightDoor: false, hood: false, trunk: false };
let parts = {};
let paintMats = [];
let pickables = [];
let headSpots = [];
let lightGlows = [];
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
function wake() {
  dirty = true;
  if (!rafId && !document.hidden) {
    clock.getDelta();
    rafId = requestAnimationFrame(animate);
  }
}

// ================= Materials =================
const paintTemplate = new THREE.MeshPhysicalMaterial({
  color: 0xc4111c, metalness: 0.88, roughness: 0.24,
  clearcoat: 1.0, clearcoatRoughness: 0.03, envMapIntensity: 1.35, side: THREE.DoubleSide,
});
paintTemplate.userData.isPaint = true;
const rimTemplate = new THREE.MeshStandardMaterial({ color: 0xd8d8d8, metalness: 1.0, roughness: 0.28 });
const detailsTemplate = new THREE.MeshStandardMaterial({ color: 0x2e3034, metalness: 0.75, roughness: 0.38 });
const glassTemplate = new THREE.MeshPhysicalMaterial({
  color: 0x1a202c, metalness: 0.2, roughness: 0.04,
  clearcoat: 1.0, clearcoatRoughness: 0.02, envMapIntensity: 1.6,
  transparent: true, opacity: 0.34, depthWrite: false,
});
const hiddenMat = new THREE.MeshBasicMaterial({ visible: false });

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

// A moving panel = a copy of the car clipped to the panel box (doors also carry their inner trim)
function addPart(key, box, hinge, label, includeTrim = false) {
  const livePlanes = boxPlanes(box);
  const pivot = new THREE.Group();
  pivot.position.copy(hinge);
  const wrapper = new THREE.Group();
  wrapper.position.copy(hinge).negate();
  pivot.add(wrapper);

  const copy = carRoot.clone(true);
  const clonedMats = new Map();
  const toRemove = [];
  copy.traverse((o) => {
    if (!o.isMesh) return;
    const isPaint = !!o.material.userData.isPaint;
    const keep = isPaint || (includeTrim && !o.material.userData.noCut);
    if (keep) {
      if (!clonedMats.has(o.material)) {
        const m = o.material.clone();
        m.clippingPlanes = livePlanes;
        m.clipShadows = true;
        clonedMats.set(o.material, m);
        if (isPaint) paintMats.push(m);
      }
      o.material = clonedMats.get(o.material);
      o.castShadow = true;
      o.userData.owner = key;
      pickables.push(o);
    } else {
      toRemove.push(o);
    }
  });
  toRemove.forEach((o) => o.parent && o.parent.remove(o));
  wrapper.add(copy);
  pivot.visible = false;
  carStage.add(pivot);
  parts[key] = { pivot, wrapper, box, basePlanes: boxPlanes(box), livePlanes, label };
}

// Static car: full model, painted shell has open panel regions cut out dynamically
function buildStaticBody(innerCuts) {
  const boxes = Object.values(parts).map((p) => p.box);
  const empty = new THREE.Box3(new THREE.Vector3(1e5, 1e5, 1e5), new THREE.Vector3(1e5 + 1, 1e5 + 1, 1e5 + 1));
  const innerBoxes = [0, 1, 2, 3].map((i) => innerCuts[i] || empty);
  const copy = carRoot.clone(true);
  const matMap = new Map();
  copy.traverse((o) => {
    if (!o.isMesh) return;
    if (!matMap.has(o.material)) {
      let m = o.material;
      const isPaint = !!m.userData.isPaint;
      if (isPaint || !m.userData.noCut) {
        const list = isPaint ? boxes : innerBoxes;
        const activeUniform = isPaint ? paintCutActive : innerCutActive;
        m = m.clone();
        m.userData.isPaint = isPaint;
        if (isPaint) paintMats.push(m);
        m.customProgramCacheKey = () => 'aero-cutout-v2';
        m.onBeforeCompile = (shader) => {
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
      }
      matMap.set(o.material, m);
    }
    o.material = matMap.get(o.material);
    const isPaint = !!o.material.userData.isPaint;
    o.castShadow = !IS_MOBILE && (isPaint || /wheel|rim|tire/i.test(o.name));
    o.receiveShadow = !IS_MOBILE;
    o.userData.owner = null;
    o.userData.isPaint = isPaint;
    if (isPaint) pickables.push(o);
  });
  carStage.add(copy);
  wheelMeshes = ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr']
    .map((n) => copy.getObjectByName(n))
    .filter(Boolean);
  return copy;
}

function pointInPart(key, worldPoint) {
  const p = parts[key];
  return p.box.containsPoint(p.wrapper.worldToLocal(worldPoint.clone()));
}

// ================= Detailed mid-mounted V8 =================
function buildEngineBay() {
  const g = new THREE.Group(); // local +Z = towards the cabin (car front)
  const M = {
    alu: new THREE.MeshStandardMaterial({ color: 0x9a9da3, metalness: 0.95, roughness: 0.32 }),
    castAlu: new THREE.MeshStandardMaterial({ color: 0x55585e, metalness: 0.85, roughness: 0.55 }),
    red: new THREE.MeshPhysicalMaterial({ color: 0xb10d16, metalness: 0.2, roughness: 0.62, clearcoat: 0.35 }),
    carbon: new THREE.MeshPhysicalMaterial({ color: 0x141518, metalness: 0.55, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 }),
    titanium: new THREE.MeshStandardMaterial({ color: 0xa3825f, metalness: 1, roughness: 0.28 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.06 }),
    black: new THREE.MeshStandardMaterial({ color: 0x0d0e10, metalness: 0.2, roughness: 0.75 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x1a1b1e, metalness: 0, roughness: 0.9 }),
    tub: new THREE.MeshStandardMaterial({ color: 0x15161a, metalness: 0.3, roughness: 0.7, side: THREE.DoubleSide }),
    yellow: new THREE.MeshStandardMaterial({ color: 0xf2c200, metalness: 0.3, roughness: 0.4 }),
  };
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, parent = g) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = false;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const tube = (pts, r, mat) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    return add(new THREE.TubeGeometry(curve, 40, r, 12, false), mat, 0, 0, 0);
  };

  // Engine bay tub (dark lined compartment)
  const W = 1.12, L = 1.06, D = 0.44, floorY = 0.27;
  add(new THREE.PlaneGeometry(W, L), M.tub, 0, floorY, 0, -Math.PI / 2);
  add(new THREE.PlaneGeometry(W, D), M.tub, 0, floorY + D / 2, L / 2);
  add(new THREE.PlaneGeometry(W, D), M.tub, 0, floorY + D / 2, -L / 2);
  add(new THREE.PlaneGeometry(L, D), M.tub, W / 2, floorY + D / 2, 0, 0, Math.PI / 2);
  add(new THREE.PlaneGeometry(L, D), M.tub, -W / 2, floorY + D / 2, 0, 0, Math.PI / 2);

  // Crankcase / block
  add(new RoundedBoxGeometry(0.44, 0.22, 0.7, 4, 0.03), M.castAlu, 0, 0.4, 0);
  add(new RoundedBoxGeometry(0.36, 0.08, 0.66, 3, 0.02), M.black, 0, 0.29, 0); // oil pan

  // Two cylinder banks (90° V)
  [-1, 1].forEach((s) => {
    const bank = new THREE.Group();
    bank.position.set(s * 0.16, 0.56, 0);
    bank.rotation.z = -s * 0.62;
    g.add(bank);
    add(new RoundedBoxGeometry(0.2, 0.17, 0.68, 4, 0.025), M.castAlu, 0, 0, 0, 0, 0, 0, bank); // head
    add(new RoundedBoxGeometry(0.19, 0.075, 0.64, 5, 0.03), M.red, 0, 0.115, 0, 0, 0, 0, bank); // red cam cover
    add(new RoundedBoxGeometry(0.07, 0.012, 0.22, 2, 0.004), M.chrome, 0, 0.155, 0.12, 0, 0, 0, bank); // badge
    for (let i = 0; i < 4; i++) {
      const z = -0.24 + i * 0.16;
      add(new THREE.CylinderGeometry(0.022, 0.022, 0.06, 14), M.black, 0.045, 0.17, z, 0, 0, 0, bank); // coil pack
      add(new THREE.BoxGeometry(0.03, 0.012, 0.02), M.yellow, 0.045, 0.205, z, 0, 0, 0, bank);
    }
    // Cam cover bolts
    for (let i = 0; i < 6; i++) {
      add(new THREE.CylinderGeometry(0.007, 0.007, 0.01, 8), M.chrome, -0.075, 0.155, -0.28 + i * 0.112, 0, 0, 0, bank);
    }
  });

  // Carbon intake plenum + 8 polished runners
  add(new RoundedBoxGeometry(0.22, 0.11, 0.6, 4, 0.04), M.carbon, 0, 0.74, 0);
  add(new RoundedBoxGeometry(0.1, 0.012, 0.34, 2, 0.005), M.red, 0, 0.8, 0);
  [-1, 1].forEach((s) => {
    for (let i = 0; i < 4; i++) {
      const z = -0.24 + i * 0.16;
      tube([[s * 0.1, 0.74, z], [s * 0.19, 0.8, z], [s * 0.27, 0.72, z], [s * 0.29, 0.63, z]], 0.022, M.alu);
    }
    // Exhaust headers 4-into-1 in titanium
    for (let i = 0; i < 4; i++) {
      const z = -0.24 + i * 0.16;
      tube([[s * 0.32, 0.5, z], [s * 0.42, 0.46, z], [s * 0.46, 0.36, z - 0.06], [s * 0.42, 0.31, -0.34], [s * 0.36, 0.3, -0.46]], 0.019, M.titanium);
    }
    add(new THREE.CylinderGeometry(0.05, 0.05, 0.14, 18), M.titanium, s * 0.33, 0.3, -0.48, Math.PI / 2); // collector

    // Carbon airboxes with cone filters
    add(new THREE.CylinderGeometry(0.085, 0.085, 0.52, 24), M.carbon, s * 0.43, 0.62, 0.02, Math.PI / 2);
    add(new THREE.CylinderGeometry(0.09, 0.09, 0.02, 24), M.alu, s * 0.43, 0.62, 0.29, Math.PI / 2);
    add(new THREE.CylinderGeometry(0.09, 0.09, 0.02, 24), M.alu, s * 0.43, 0.62, -0.25, Math.PI / 2);
    tube([[s * 0.43, 0.62, 0.3], [s * 0.36, 0.7, 0.38], [s * 0.14, 0.76, 0.36], [s * 0.06, 0.75, 0.3]], 0.04, M.carbon);
  });

  // Throttle body
  add(new THREE.CylinderGeometry(0.05, 0.05, 0.07, 24), M.alu, 0, 0.75, 0.33, Math.PI / 2);

  // Rear muffler box + accessory drive (pulleys, belt)
  add(new RoundedBoxGeometry(0.9, 0.16, 0.2, 3, 0.04), M.titanium, 0, 0.32, -0.6);
  [[0, 0.42, 0.09], [0.13, 0.5, 0.055], [-0.13, 0.5, 0.055], [0.1, 0.33, 0.045]].forEach(([x, y, r]) => {
    add(new THREE.CylinderGeometry(r, r, 0.03, 28), M.alu, x, y, -0.37, Math.PI / 2);
    add(new THREE.CylinderGeometry(r * 0.35, r * 0.35, 0.04, 16), M.black, x, y, -0.38, Math.PI / 2);
  });
  add(new THREE.TorusGeometry(0.17, 0.008, 6, 48), M.rubber, 0, 0.44, -0.36).scale.set(1, 0.7, 1);

  // Coolant expansion tank + oil filler
  add(new RoundedBoxGeometry(0.14, 0.08, 0.12, 3, 0.02), new THREE.MeshStandardMaterial({ color: 0xe8e4d8, roughness: 0.35, transparent: true, opacity: 0.78 }), 0.38, 0.52, 0.42);
  add(new THREE.CylinderGeometry(0.025, 0.025, 0.03, 16), M.yellow, 0.38, 0.575, 0.42);
  add(new THREE.CylinderGeometry(0.028, 0.028, 0.03, 16), M.yellow, -0.38, 0.52, 0.4);

  // Carbon strut bars across the bay (kept inside the bay walls)
  const brace = new THREE.BoxGeometry(1.0, 0.025, 0.05);
  add(brace, M.carbon, 0, 0.81, 0.3);
  add(brace, M.carbon, 0, 0.81, -0.3);
  [-0.46, 0.46].forEach((x) => [0.3, -0.3].forEach((z) => add(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 16), M.alu, x, 0.81, z)));

  // Dark carbon firewall behind seats (covers factory beige bulkhead)
  add(new THREE.BoxGeometry(1.22, 0.52, 0.04), M.carbon, 0, 0.62, 0.56);
  return g;
}

function buildFrunk() {
  const g = new THREE.Group();
  const felt = new THREE.MeshStandardMaterial({ color: 0x17181b, roughness: 0.95, side: THREE.DoubleSide });
  const W = 0.86, L = 0.62, D = 0.26, y0 = 0.36;
  const plane = (w, h, x, y, z, rx, ry) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), felt);
    m.position.set(x, y, z); m.rotation.set(rx, ry, 0); m.receiveShadow = true; g.add(m);
  };
  plane(W, L, 0, y0, 0, -Math.PI / 2, 0);
  plane(W, D, 0, y0 + D / 2, L / 2, 0, 0);
  plane(W, D, 0, y0 + D / 2, -L / 2, 0, 0);
  plane(L, D, W / 2, y0 + D / 2, 0, 0, Math.PI / 2);
  plane(L, D, -W / 2, y0 + D / 2, 0, 0, Math.PI / 2);
  const bag = new THREE.Mesh(
    new RoundedBoxGeometry(0.5, 0.2, 0.34, 4, 0.05),
    new THREE.MeshStandardMaterial({ color: 0x3b2618, roughness: 0.6 })
  );
  bag.position.set(0.08, y0 + 0.1, 0);
  bag.castShadow = true;
  g.add(bag);
  return g;
}

// ================= Loading =================
let progress = 0;
function setProgress(p) {
  progress = Math.max(progress, p);
  loaderBar.style.width = `${Math.round(progress * 100)}%`;
  loaderPct.textContent = `${Math.round(progress * 100)}%`;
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
  glassTemplate.userData.noCut = true;
  rimTemplate.userData.noCut = true;
}

function prepareGenericMaterials(model) {
  const paintNameRe = /paint|body|car_?paint|exterior|shell|clearcoat|lambo|yellow|red|karosserie/i;
  const ignoreRe = /glass|window|windshield|wheel|rim|tire|tyre|brake|caliper|disc|light|lamp|grille|interior|seat|mirror|carbon|black|rubber|chrome|exhaust|logo|emblem|badge/i;
  const glassRe = /glass|window|windshield|far_?glass/i;
  const wheelRe = /wheel|rim|tire|tyre|brake|caliper|disc/i;

  const paintSet = new Set();
  const matScores = new Map();
  const tmpBox = new THREE.Box3();
  const tmpSize = new THREE.Vector3();

  model.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const nameStr = `${o.name} ${mats.map((m) => m.name).join(' ')}`;
    if (glassRe.test(nameStr)) {
      mats.forEach((m) => (m.userData.noCut = true));
      return;
    }
    if (wheelRe.test(nameStr)) {
      mats.forEach((m) => (m.userData.noCut = true));
      return;
    }
    tmpBox.setFromObject(o);
    tmpBox.getSize(tmpSize);
    const area = tmpSize.x * tmpSize.y + tmpSize.y * tmpSize.z + tmpSize.x * tmpSize.z;
    mats.forEach((m) => {
      if (m.transparent && m.opacity < 0.85) {
        m.userData.noCut = true;
        return;
      }
      if (paintNameRe.test(m.name) || (paintNameRe.test(o.name) && !ignoreRe.test(m.name))) {
        paintSet.add(m);
      }
      if (!ignoreRe.test(m.name) && !ignoreRe.test(o.name)) {
        matScores.set(m, (matScores.get(m) || 0) + area);
      }
    });
  });

  if (paintSet.size === 0 && matScores.size > 0) {
    let bestMat = null;
    let bestScore = -1;
    matScores.forEach((score, m) => {
      if (score > bestScore) { bestScore = score; bestMat = m; }
    });
    if (bestMat) paintSet.add(bestMat);
  }

  const paintCloneMap = new Map();
  model.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    if (Array.isArray(o.material)) return;
    const m = o.material;
    if (paintSet.has(m)) {
      if (!paintCloneMap.has(m)) {
        const pm = paintTemplate.clone();
        pm.userData.isPaint = true;
        paintCloneMap.set(m, pm);
      }
      o.material = paintCloneMap.get(m);
    }
  });
}

function clearCarStage() {
  while (carStage.children.length) carStage.remove(carStage.children[0]);
  parts = {};
  paintMats = [];
  pickables = [];
  headSpots = [];
  lightGlows = [];
  wheelMeshes = [];
  Object.keys(partsState).forEach((k) => {
    partsState[k] = false;
    syncPartUI(k);
  });
}

function updateCarUI(carMeta) {
  const titleEl = document.getElementById('hero-title');
  const descEl = document.getElementById('hero-desc');
  const priceEl = document.getElementById('hero-price');
  if (titleEl) titleEl.innerHTML = `${carMeta.title}<br /><em>${carMeta.sub}</em>`;
  if (descEl) descEl.textContent = carMeta.desc;
  if (priceEl) priceEl.textContent = carMeta.price;
  const ids = ['spec-hp', 'spec-acc', 'spec-top', 'spec-trq'];
  ids.forEach((id, idx) => {
    const el = document.getElementById(id);
    if (el) el.dataset.count = String(carMeta.specs[idx]);
  });
}

function mountCar(sourceScene, carMeta, isInitial = false) {
  clearCarStage();
  FRONT = urlFront ? Math.sign(Number(urlFront)) || -1 : carMeta.front;
  updateCarUI(carMeta);

  const model = sourceScene.clone(true);
  if (carMeta.isFerrari) prepareFerrariMaterials(model);
  else prepareGenericMaterials(model);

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

  // Solid satin door-edge finishers (visible only when door opens) & inset sill plates
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0x16171b, roughness: 0.48, metalness: 0.4 });
  const latchMat = new THREE.MeshStandardMaterial({ color: 0xd4d4d8, roughness: 0.2, metalness: 0.95 });
  const goldStripMat = new THREE.MeshStandardMaterial({ color: 0xc9a86a, roughness: 0.28, metalness: 0.9 });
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
    capGroup.add(rearCap, latch, frontCap);
    parts[key].wrapper.add(capGroup);
    parts[key].capGroup = capGroup;

    // Inset door sill plate with gold accent inside static doorway
    const sill = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.018, Math.abs(zAt(doorF1) - zAt(doorF0)) * 0.88), edgeMat);
    sill.position.set(sx * half * 0.76, H * 0.225, zAt((doorF0 + doorF1) / 2));
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.021, Math.abs(zAt(doorF1) - zAt(doorF0)) * 0.48), goldStripMat);
    strip.position.set(sx * half * 0.77, H * 0.227, zAt((doorF0 + doorF1) / 2));
    carStage.add(sill, strip);
  });

  buildStaticBody([
    makeBox(-half * 0.6, half * 0.6, H * 0.5, H * 1.3, 0.05, 0.33),
    doorBoxL,
    doorBoxR,
  ]);

  const engine = buildEngineBay();
  engine.position.set(0, 0, zAt(0.2));
  engine.rotation.y = FRONT > 0 ? 0 : Math.PI;
  engine.visible = false;
  engineGroup = engine;
  carStage.add(engine);
  bayLight.position.set(0, H * 0.85, zAt(0.2));

  const frunk = buildFrunk();
  frunk.position.set(0, 0, zAt(0.83));
  frunk.rotation.y = FRONT > 0 ? 0 : Math.PI;
  frunk.visible = false;
  frunkGroup = frunk;
  carStage.add(frunk);
  frunkLight.position.set(0, H * 0.75, zAt(0.82));

  if (carMeta.ao) {
    new THREE.TextureLoader().load(carMeta.ao, (tex) => {
      const ao = new THREE.Mesh(
        new THREE.PlaneGeometry(0.655 * 4 * s, 1.3 * 4 * s),
        new THREE.MeshBasicMaterial({ map: tex, blending: THREE.MultiplyBlending, toneMapped: false, transparent: true, premultipliedAlpha: true })
      );
      ao.rotation.x = -Math.PI / 2;
      if (model.rotation.y) ao.rotation.z = model.rotation.y;
      ao.position.set(model.position.x, 0.004, model.position.z);
      ao.renderOrder = 2;
      carStage.add(ao);
      wake();
    });
  } else {
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(half * 2.6, CAR_LENGTH * 1.18),
      new THREE.MeshBasicMaterial({
        map: radialTexture([[0, 'rgba(0,0,0,0.75)'], [0.6, 'rgba(0,0,0,0.32)'], [1, 'rgba(0,0,0,0)']]),
        transparent: true, depthWrite: false,
      })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.004;
    carStage.add(shadow);
  }

  [-1, 1].forEach((sx) => {
    const sp = new THREE.SpotLight(0xeaf4ff, lightsOn ? 8 : 0, 12, Math.PI / 7, 0.7, 1.6);
    sp.position.set(sx * half * 0.62, H * 0.42, zAt(0.97));
    sp.target.position.set(sx * half * 0.7, 0, zAt(0.97) + FRONT * 5);
    carStage.add(sp, sp.target);
    headSpots.push(sp);
  });
  const tailGlow = new THREE.PointLight(0xff1e27, lightsOn ? 1.4 : 0, 2.6, 1.8);
  tailGlow.position.set(0, H * 0.56, zAt(0.0) - FRONT * 0.18);
  carStage.add(tailGlow);
  lightGlows.push(tailGlow);

  renderer.shadowMap.needsUpdate = true;
  wake();
  if (isInitial) {
    setProgress(1);
    setTimeout(startShow, 350);
  } else {
    goToView('hero', 1.2);
    countUp(0);
  }
}

function loadCar(carId, isInitial = false) {
  const carMeta = CARS[carId];
  if (!carMeta) return;
  activeCarId = carId;
  const token = ++loadToken;

  document.querySelectorAll('.car-tab').forEach((b) => {
    b.classList.toggle('active', b.dataset.car === carId);
    b.classList.toggle('loading', !isInitial && b.dataset.car === carId && !carCache.has(carId));
  });

  if (carCache.has(carId)) {
    mountCar(carCache.get(carId), carMeta, isInitial);
    document.querySelectorAll('.car-tab').forEach((b) => b.classList.remove('loading'));
    return;
  }

  if (!isInitial) {
    hoverHint.textContent = `Загрузка ${carMeta.sub}…`;
    hoverHint.style.left = '50%';
    hoverHint.style.top = '88px';
    hoverHint.classList.remove('hidden');
  }

  loader.load(
    carMeta.url,
    (gltf) => {
      carCache.set(carId, gltf.scene);
      document.querySelectorAll('.car-tab').forEach((b) => b.classList.remove('loading'));
      if (token !== loadToken) return;
      hoverHint.classList.add('hidden');
      mountCar(gltf.scene, carMeta, isInitial);
    },
    (e) => {
      if (!isInitial || token !== loadToken) return;
      if (e.total) setProgress((e.loaded / e.total) * 0.9);
      else setProgress(Math.min(0.9, progress + 0.02));
    },
    (err) => {
      console.error(err);
      document.querySelectorAll('.car-tab').forEach((b) => b.classList.remove('loading'));
      if (isInitial) loaderPct.textContent = 'Ошибка сети';
      else hoverHint.textContent = 'Не удалось загрузить модель';
    }
  );
}

loadCar('ferrari', true);

function startShow() {
  document.getElementById('loader').classList.add('done');
  document.body.classList.add('ready');
  ready = true;
  goToView('hero', 3.2);
  setTimeout(() => (controls.enabled = true), 1500);
  countUp();
}

function countUp(baseDelay = 700) {
  document.querySelectorAll('[data-count]').forEach((el, i) => {
    const target = parseFloat(el.dataset.count);
    const dec = parseInt(el.dataset.dec || '0', 10);
    const t0 = performance.now() + baseDelay + i * 120;
    const step = (now) => {
      const t = Math.min(Math.max((now - t0) / 1600, 0), 1);
      const e = 1 - Math.pow(1 - t, 4);
      el.textContent = (target * e).toFixed(dec).replace('.', ',');
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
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

function goToView(key, duration = 1.4) {
  const p = cameraViews[key];
  if (!p) return;
  const pos = new THREE.Vector3(...p.pos);
  const tgt = new THREE.Vector3(...p.target);
  if (FRONT < 0) { pos.x *= -1; pos.z *= -1; tgt.x *= -1; tgt.z *= -1; }
  // Portrait phones: pull the camera back so the whole car fits the narrow screen
  if (!p.minDist && camera.aspect < 1) {
    const fit = THREE.MathUtils.clamp(0.85 / camera.aspect, 1, 1.7);
    pos.sub(tgt).multiplyScalar(fit).add(tgt);
  }
  controls.minDistance = p.minDist || 2.6;
  camAnim = { startPos: camera.position.clone(), endPos: pos, startTarget: controls.target.clone(), endTarget: tgt, t: 0, duration };
  if (key === 'engine' && !partsState.trunk) togglePart('trunk', true);
  wake();
  document.body.classList.toggle('focus-view', key === 'engine' || key === 'cabin');
  document.querySelectorAll('.view-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === key));
}

document.querySelectorAll('.car-tab').forEach((b) => {
  b.addEventListener('click', () => {
    if (b.dataset.car !== activeCarId) loadCar(b.dataset.car, false);
  });
});

// ================= UI =================
document.querySelectorAll('.view-btn').forEach((b) => b.addEventListener('click', () => goToView(b.dataset.view)));

const BASE_PRICE = 24900000;
let paintExtra = 0;
let rimExtra = 0;
const priceEl = document.getElementById('hero-price');
function updatePrice() {
  if (!priceEl) return;
  const total = BASE_PRICE + paintExtra + rimExtra;
  priceEl.textContent = `${total.toLocaleString('ru-RU')} ₽`;
}

const colorName = document.getElementById('color-name');
document.querySelectorAll('.swatch').forEach((sw) => {
  sw.addEventListener('click', () => {
    const apply = (m) => {
      m.color.set(sw.dataset.color);
      m.metalness = parseFloat(sw.dataset.metal);
      m.roughness = parseFloat(sw.dataset.rough);
    };
    apply(paintTemplate);
    paintMats.forEach(apply);
    colorName.textContent = sw.dataset.name;
    paintExtra = parseInt(sw.dataset.price || '0', 10);
    updatePrice();
    document.querySelectorAll('.swatch').forEach((x) => x.classList.remove('active'));
    sw.classList.add('active');
    wake();
  });
});

const rimName = document.getElementById('rim-name');
document.querySelectorAll('.rim-swatch').forEach((sw) => {
  sw.addEventListener('click', () => {
    rimTemplate.color.set(sw.dataset.color);
    rimTemplate.metalness = parseFloat(sw.dataset.metal);
    rimTemplate.roughness = parseFloat(sw.dataset.rough);
    if (rimName) rimName.textContent = sw.dataset.name;
    rimExtra = parseInt(sw.dataset.price || '0', 10);
    updatePrice();
    document.querySelectorAll('.rim-swatch').forEach((x) => x.classList.remove('active'));
    sw.classList.add('active');
    wake();
  });
});

// Photo Mode (instant PNG snapshot) & Zen Mode (hide UI)
const shotBtn = document.getElementById('btn-shot');
if (shotBtn) {
  shotBtn.addEventListener('click', () => {
    renderer.render(scene, camera);
    const link = document.createElement('a');
    link.download = `AERO-GT-Spider.png`;
    link.href = renderer.domElement.toDataURL('image/png');
    link.click();
  });
}

const zenBtn = document.getElementById('btn-zen');
function toggleZen() {
  const on = document.body.classList.toggle('zen-mode');
  if (zenBtn) {
    zenBtn.classList.toggle('active', on);
    zenBtn.textContent = on ? 'Показать UI' : 'Без UI';
  }
  updateLens();
  wake();
}
if (zenBtn) zenBtn.addEventListener('click', toggleZen);

const viewKeys = Object.keys(cameraViews);
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  if (e.key === 'h' || e.key === 'H' || e.key === 'р' || e.key === 'Р') toggleZen();
  else if (e.code === 'Space') { e.preventDefault(); autoBtn.click(); }
  else if (e.key >= '1' && e.key <= '9') {
    const k = viewKeys[Number(e.key) - 1];
    if (k) goToView(k);
  }
});

const THEMES = {
  studio: { bg: 0x0b0b0d, key: 0xfff4e6, rim: 0xc9d8ff, ring: 0xc9a86a },
  sunset: { bg: 0x130b09, key: 0xffb870, rim: 0xff6b4a, ring: 0xf59e0b },
  neon: { bg: 0x060913, key: 0x7dd3fc, rim: 0xf43f5e, ring: 0x38bdf8 },
};
document.querySelectorAll('.theme-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const t = THEMES[btn.dataset.theme];
    if (!t) return;
    scene.background.setHex(t.bg);
    scene.fog.color.setHex(t.bg);
    overlayMat.color.setHex(t.bg);
    keyLight.color.setHex(t.key);
    rimLight.color.setHex(t.rim);
    ringMat.color.setHex(t.ring);
    document.querySelectorAll('.theme-btn').forEach((x) => x.classList.remove('active'));
    btn.classList.add('active');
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

function syncPartUI(key) {
  const btn = document.querySelector(`.part-btn[data-part="${key}"]`);
  if (btn) btn.classList.toggle('open', partsState[key]);
  document.getElementById('btn-toggle-all').textContent = Object.values(partsState).every(Boolean) ? 'Закрыть всё' : 'Открыть всё';
}
function togglePart(key, force) {
  partsState[key] = typeof force === 'boolean' ? force : !partsState[key];
  syncPartUI(key);
  wake();
}
document.querySelectorAll('.part-btn').forEach((b) => b.addEventListener('click', () => togglePart(b.dataset.part)));
document.getElementById('btn-toggle-all').addEventListener('click', () => {
  const all = Object.values(partsState).every(Boolean);
  Object.keys(partsState).forEach((k) => togglePart(k, !all));
});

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
  headSpots.forEach((sp) => (sp.intensity = lightsOn ? 8 : 0));
  lightGlows.forEach((l) => (l.intensity = lightsOn ? 1.4 : 0));
  wake();
});

// ================= Picking =================
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downPos = { x: 0, y: 0 };

function pick(e) {
  if (!ready) return null;
  pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  for (const h of raycaster.intersectObjects(pickables, false)) {
    const owner = h.object.userData.owner;
    if (owner) {
      if (!parts[owner].pivot.visible) continue;
      if (pointInPart(owner, h.point)) return owner;
      continue;
    }
    if (h.object.userData.isPaint) {
      const hitKey = Object.keys(parts).find((k) => parts[k].box.containsPoint(h.point));
      if (hitKey) {
        if (!parts[hitKey].pivot.visible) return hitKey;
        continue;
      }
    }
    return null;
  }
  return null;
}

let lastPickTime = 0;
renderer.domElement.addEventListener('pointerdown', (e) => (downPos = { x: e.clientX, y: e.clientY }));
renderer.domElement.addEventListener('pointermove', (e) => {
  if (IS_MOBILE || e.pointerType === 'touch') return;
  if (e.buttons) { hoverHint.classList.add('hidden'); return; }
  const now = performance.now();
  if (now - lastPickTime < 55) return;
  lastPickTime = now;
  const key = pick(e);
  if (key) {
    hoverHint.textContent = `${partsState[key] ? 'Закрыть' : 'Открыть'} · ${parts[key].label}`;
    hoverHint.style.left = `${e.clientX}px`;
    hoverHint.style.top = `${e.clientY}px`;
    hoverHint.classList.remove('hidden');
    container.style.cursor = 'pointer';
  } else {
    hoverHint.classList.add('hidden');
    container.style.cursor = '';
  }
});
renderer.domElement.addEventListener('pointerup', (e) => {
  if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 6) return;
  const key = pick(e);
  if (key) togglePart(key);
});
controls.addEventListener('start', () => {
  camAnim = null;
  wake();
});
controls.addEventListener('change', () => {
  wake();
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
controls.maxDistance = IS_MOBILE ? 20 : 13;

addEventListener('resize', () => {
  updateLens();
  renderer.setSize(innerWidth, innerHeight);
  if (mirror) mirror.getRenderTarget().setSize(Math.round(innerWidth * MIRROR_RES * renderer.getPixelRatio()), Math.round(innerHeight * MIRROR_RES * renderer.getPixelRatio()));
  wake();
});

// Mobile bottom sheet
function setMobileSheet(open) {
  configEl.classList.toggle('open', open);
  document.body.classList.toggle('sheet-open', open);
  updateLens();
  wake();
}
document.querySelector('.config-head').addEventListener('click', () => {
  if (innerWidth <= 760) setMobileSheet(!configEl.classList.contains('open'));
});
renderer.domElement.addEventListener('pointerdown', () => {
  if (innerWidth <= 760 && configEl.classList.contains('open')) setMobileSheet(false);
});

// ================= Loop =================
const _m = new THREE.Matrix4();
const _dir = new THREE.Vector3();
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && (rollingShot || controls.autoRotate || camAnim || dirty)) wake();
});

function animate() {
  rafId = 0;
  if (document.hidden) return;
  const rawDt = clock.getDelta();
  const k = 1 - Math.exp(-5 * Math.min(rawDt, 0.5));

  let partsMoving = false;
  if (carBox) {
    const swing = (key, axis, angle) => {
      const p = parts[key];
      const target = partsState[key] ? angle : 0;
      const cur = p.pivot.rotation[axis];
      if (Math.abs(target - cur) > 0.0005) {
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
    // Hide closed part clones completely (cuts GPU vertex load by ~75% when closed!)
    const openL = partsState.leftDoor || Math.abs(parts.leftDoor.pivot.rotation.y) > 0.002;
    const openR = partsState.rightDoor || Math.abs(parts.rightDoor.pivot.rotation.y) > 0.002;
    const openH = partsState.hood || Math.abs(parts.hood.pivot.rotation.x) > 0.002;
    const openT = partsState.trunk || Math.abs(parts.trunk.pivot.rotation.x) > 0.002;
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
    if (engineGroup) engineGroup.visible = openT;
    if (frunkGroup) frunkGroup.visible = openH;
    if (parts.leftDoor?.capGroup) parts.leftDoor.capGroup.visible = openL;
    if (parts.rightDoor?.capGroup) parts.rightDoor.capGroup.visible = openR;
    if (partsMoving) {
      Object.values(parts).forEach((p) => {
        if (!p.pivot.visible) return;
        p.wrapper.updateWorldMatrix(true, false);
        _m.copy(p.wrapper.matrixWorld);
        p.basePlanes.forEach((bp, i) => p.livePlanes[i].copy(bp).applyMatrix4(_m));
      });
      renderer.shadowMap.needsUpdate = true;
    }
    const bayTarget = partsState.trunk ? 1.6 : 0;
    const frunkTarget = partsState.hood ? 1.0 : 0;
    if (Math.abs(bayLight.intensity - bayTarget) > 0.005 || Math.abs(frunkLight.intensity - frunkTarget) > 0.005) {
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

  if (controls.update()) camMoving = true;
  if (controls.autoRotate) camMoving = true;

  if (rollingShot && wheelMeshes.length) {
    const spin = Math.min(rawDt, 0.05) * 9 * FRONT;
    wheelMeshes.forEach((w) => (w.rotation.x -= spin));
    partsMoving = true;
  }

  _dir.subVectors(camera.position, controls.target).setY(0);
  const horiz = _dir.length();
  const flat = horiz / camera.position.distanceTo(controls.target);
  const bgTarget = ready && flat > 0.75 ? 1 : 0;
  const bgFading = Math.abs(backdropMat.opacity - bgTarget) > 0.005;

  if (dirty || partsMoving || camMoving || bgFading) {
    _dir.normalize();
    backdrop.position.set(controls.target.x - _dir.x * 9, 2.3, controls.target.z - _dir.z * 9);
    backdrop.lookAt(camera.position.x, 2.3, camera.position.z);
    backdropMat.opacity = bgFading ? THREE.MathUtils.lerp(backdropMat.opacity, bgTarget, k) : bgTarget;

    const under = camera.position.y < 0.05;
    floorGroup.visible = !under;
    if (mirror) mirror.visible = !under && !document.body.classList.contains('focus-view');

    renderer.render(scene, camera);
    dirty = false;
  }

  if (partsMoving || camMoving || bgFading || rollingShot || controls.autoRotate) {
    rafId = requestAnimationFrame(animate);
  }
}
wake();
