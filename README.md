# AERO GT Spider — 3D Supercar Showroom & Configurator

**[English](#english) · [Русский](#русский)**

**Live Demo (GitHub Pages):** https://zyeeyz.github.io/aero-gt-3d/

---

## English

Interactive 3D supercar showroom built with **Three.js**, featuring a real-time exterior & wheel configurator, animated body panels, 9 camera presets, 3 studio atmospheres, and a built-in **RU / EN** language switcher.

### Features

- **Exterior & Wheel Configurator:** 7 metallic & gloss paint finishes (`Rosso Corsa`, `Giallo Modena`, `Blu Tour de France`, `Verde British`, `Grigio Titanio`, `Bianco Avus`, `Nero Daytona`) and 4 wheel finishes (`Silver`, `Matte Black`, `Gold`, `Bronze`) with live price calculation.
- **Interactive Body Panels:** smoothly open/close the left door, right door, front hood, and engine cover (via the configurator panel or by clicking directly on the 3D car), plus an **Open All / Close All** button.
- **9 Camera Views:** Overview, Front, Left, Right, Rear, Top, Under, Cabin, and Engine — plus full 360° orbit and zoom.
- **3 Lighting Atmospheres:** Studio, Sunset, and Neon.
- **Showroom Controls:** Headlights toggle, Auto-Rotate, Rolling Shot (wheel spin), HD PNG Snapshot, Hide UI mode (`H` key), and **RU / EN** interface toggle.
- **Desktop & Mobile Ready:** responsive layout and crisp rendering with uncapped FPS.

### Local Run

Serve the project folder with any static HTTP server:

```bash
python -m http.server 8080
```

Then open `http://localhost:8080` in your browser.

### Project Structure

- `index.html` — showroom layout, configurator, and camera rail
- `style.css` — responsive desktop & mobile styling
- `app.js` — Three.js 3D scene, PBR materials, panel animations, camera controls, and RU/EN i18n

---

## Русский

Интерактивный 3D-шоурум суперкара на базе **Three.js** с конфигуратором кузова и дисков, открывающимися элементами, 9 ракурсами камеры, 3 атмосферами и переключателем языка **RU / EN**.

### Возможности

- **Конфигуратор кузова и дисков:** 7 цветов лакокрасочного покрытия (`Rosso Corsa`, `Giallo Modena`, `Blu Tour de France`, `Verde British`, `Grigio Titanio`, `Bianco Avus`, `Nero Daytona`) и 4 варианта дисков (`Серебро`, `Чёрный мат`, `Золото`, `Бронза`) с пересчётом цены.
- **Интерактивные элементы кузова:** плавное открытие и закрытие левой/правой двери, капота и крышки двигателя (через панель или кликом прямо по 3D-модели), плюс кнопка «Открыть всё».
- **9 ракурсов камеры:** Обзор, Спереди, Слева, Справа, Сзади, Сверху, Снизу, Салон и Двигатель — плюс свободное вращение и зум.
- **3 атмосферы сцены:** Студия, Закат и Неон.
- **Управление сценой:** включение/выключение фар, автовращение, имитация движения с вращением колёс, кнопка «Снимок», режим «Без UI» (клавиша `H`) и смена языка **RU / EN**.
- **ПК и смартфоны:** адаптивный интерфейс и чёткий рендер без ограничений FPS.

### Локальный запуск

```bash
python -m http.server 8080
```

Откройте `http://localhost:8080` в браузере.

### Структура проекта

- `index.html` — разметка шоурума, конфигуратора и панели ракурсов
- `style.css` — адаптивные стили для ПК и смартфонов
- `app.js` — 3D-сцена Three.js, материалы, анимация элементов кузова, камера и переключение языка RU/EN
