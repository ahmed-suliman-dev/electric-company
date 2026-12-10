/**
 * Roofwise — 3D scene for the guided tour (v2.7)
 *
 * A Saudi-style villa on its plot, the street, a palm tree or two, an electricity meter on the
 * boundary wall and a grid pole. The tour drives it through createTourScene():
 *   view(name)                 fly the camera to a named viewpoint
 *   placePanels(n, tilt, az)   drop n panels on the roof (tilt °, azimuth ° from south, + = west)
 *   sunDay(on)                 play a sun-across-the-sky day with energy flowing to the house
 *   tag(id, text | null)       show / hide a floating label anchored to a scene point
 * Units are metres. +z is south (the street side, facing the camera), +x is east.
 */

// ─── Imports ──────────────────────────────────────────────────────────────────
import {
  Scene, PerspectiveCamera, WebGLRenderer, Color, Fog, HemisphereLight, DirectionalLight, Mesh, Group,
  BoxGeometry, PlaneGeometry, CylinderGeometry, SphereGeometry, MeshStandardMaterial, MeshBasicMaterial,
  Vector3, PCFShadowMap, SRGBColorSpace, ACESFilmicToneMapping, CanvasTexture, SpriteMaterial,
  Sprite, CatmullRomCurve3, TubeGeometry, ConeGeometry,
} from './three.v0187.min.mjs';

// ─── Constants ────────────────────────────────────────────────────────────────

const HOUSE = { w: 16, d: 13, h: 7 }; // villa footprint and roof height
const PANEL = { w: 1.13, l: 2.28 }; // 550 W module (portrait)
const ROOF = { x0: -7.1, x1: 7.1, z0: -5.8, z1: 5.8 }; // usable roof inside the parapet
const KEEP_OUT = [
  { x0: -7.6, x1: -3.2, z0: -6.6, z1: -2.6 }, // stair room
  { x0: 3.6, x1: 7.6, z0: -6.6, z1: -4.6 }, // A/C outdoor units
];
const METER = new Vector3(-3.3, 1.45, 12.3);
const POLE_TOP = new Vector3(-12, 7.6, 15.2);

/** Camera viewpoints: position and look-at target. */
const VIEWS = {
  intro: { pos: [26, 10, 32], at: [0, 3.5, 0], orbit: true },
  city: { pos: [17, 5.5, 25], at: [0, 3.6, 0] },
  bills: { pos: [2.2, 2.4, 18.5], at: [-3.3, 1.6, 12.2] },
  roof: { pos: [13, 21, 17], at: [0, 6.8, 0.5] },
  sun: { pos: [-24, 9, 30], at: [-2, 7, 2] },
  result: { pos: [19, 19, 25], at: [0, 5, 0], orbit: true },
};

// ─── Small helpers ────────────────────────────────────────────────────────────

const mat = (color, o = {}) => new MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...o });
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const reduced = () => matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Box mesh with its base centred at (x, y, z). */
function box(w, h, d, material, x = 0, y = 0, z = 0, shadow = true) {
  const m = new Mesh(new BoxGeometry(w, h, d), material);
  m.position.set(x, y + h / 2, z);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}
/** Vertical gradient texture used as the sky. */
function skyTexture(top, bottom) {
  const c = document.createElement('canvas');
  c.width = 2;
  c.height = 256;
  const g = c.getContext('2d'), grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, top);
  grad.addColorStop(1, bottom);
  g.fillStyle = grad;
  g.fillRect(0, 0, 2, 256);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}
/** Soft round glow sprite (sun halo, energy dots). */
function glowSprite(color, size) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d'), grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, color);
  grad.addColorStop(0.35, color);
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  const s = new Sprite(new SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
  s.scale.set(size, size, 1);
  return s;
}
/** Solar-cell look for the panel face. */
function cellTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#16305a';
  g.fillRect(0, 0, 64, 128);
  g.strokeStyle = '#5d7fb8';
  g.lineWidth = 1;
  for (let x = 0; x <= 64; x += 10.6) g.strokeRect(x, 0, 0, 128);
  for (let y = 0; y <= 128; y += 10.6) g.strokeRect(0, y, 64, 0);
  g.strokeStyle = '#c9d4e6';
  g.lineWidth = 3;
  g.strokeRect(1, 1, 62, 126);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ─── Scene construction ───────────────────────────────────────────────────────

function buildWorld(scene) {
  const sand = mat('#e6d4b3'), paving = mat('#d9cdb8'), wallMat = mat('#efe5d3'), trim = mat('#c9b48f');
  const glass = mat('#2b4a5e', { roughness: 0.25, metalness: 0.3 }), wood = mat('#7b5537');
  const white = mat('#f6f4ef'), dark = mat('#3f454b'), asphalt = mat('#55595e', { roughness: 0.95 });

  // Ground, street and pavement
  const ground = new Mesh(new PlaneGeometry(260, 260), sand);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  scene.add(box(26, 0.04, 23, paving, 0, 0, 0.5, false));
  scene.add(box(120, 0.03, 9, asphalt, 0, 0, 19, false));
  scene.add(box(120, 0.12, 2.6, mat('#cfc6b6'), 0, 0, 13.6, false));
  for (let x = -56; x < 60; x += 6) scene.add(box(3, 0.035, 0.22, white, x, 0, 19, false));

  // Boundary wall with a gate gap in the middle of the front
  const wallH = 2.3, t = 0.3;
  scene.add(box(26, wallH, t, wallMat, 0, 0, -11));
  scene.add(box(t, wallH, 23, wallMat, -13, 0, 0.5));
  scene.add(box(t, wallH, 23, wallMat, 13, 0, 0.5));
  scene.add(box(10.5, wallH, t, wallMat, -7.75, 0, 12));
  scene.add(box(10.5, wallH, t, wallMat, 7.75, 0, 12));
  scene.add(box(0.7, wallH + 0.5, 0.7, trim, -2.6, 0, 12));
  scene.add(box(0.7, wallH + 0.5, 0.7, trim, 2.6, 0, 12));
  scene.add(box(4.5, 2.1, 0.12, mat('#6d5844', { metalness: 0.4, roughness: 0.5 }), 0, 0, 12));

  // Electricity meter on the outside of the wall
  const meter = box(0.75, 0.95, 0.22, white, METER.x, 1, 12.26);
  scene.add(meter);
  scene.add(box(0.45, 0.3, 0.05, mat('#9dc7d9', { emissive: '#2b6f8a', emissiveIntensity: 0.4 }), METER.x, 1.45, 12.4, false));

  // Villa body, cornice band, parapet
  const house = new Group();
  house.add(box(HOUSE.w, HOUSE.h, HOUSE.d, wallMat));
  house.add(box(HOUSE.w + 0.3, 0.3, HOUSE.d + 0.3, trim, 0, 3.4, 0));
  house.add(box(HOUSE.w + 0.3, 0.25, HOUSE.d + 0.3, trim, 0, HOUSE.h, 0));
  const p = 0.25, ph = 0.9, top = HOUSE.h + 0.25;
  house.add(box(HOUSE.w + 0.3, ph, p, wallMat, 0, top, HOUSE.d / 2));
  house.add(box(HOUSE.w + 0.3, ph, p, wallMat, 0, top, -HOUSE.d / 2));
  house.add(box(p, ph, HOUSE.d, wallMat, HOUSE.w / 2, top, 0));
  house.add(box(p, ph, HOUSE.d, wallMat, -HOUSE.w / 2, top, 0));
  // Roof surface
  house.add(box(HOUSE.w - 0.2, 0.06, HOUSE.d - 0.2, mat('#d8d2c6'), 0, HOUSE.h + 0.2, 0, false));
  // Stair room and A/C units on the roof
  house.add(box(4, 2.7, 3.6, wallMat, -5.4, HOUSE.h + 0.25, -4.6));
  house.add(box(1, 2, 0.08, wood, -4.6, HOUSE.h + 0.25, -2.78));
  for (let i = 0; i < 3; i++) house.add(box(0.9, 0.7, 0.45, white, 4.4 + i * 1.1, HOUSE.h + 0.25, -5.6));

  // Windows on the front (south) and the east/west sides, two floors
  const front = HOUSE.d / 2 + 0.03;
  for (const y of [1.2, 4.5]) {
    for (const x of [-5.6, -2.4, 2.4, 5.6]) {
      if (y < 2 && Math.abs(x) < 3) continue; // leave room for the door
      house.add(box(1.9, 1.6, 0.1, trim, x, y - 0.1, front));
      house.add(box(1.6, 1.35, 0.12, glass, x, y, front + 0.02, false));
    }
    for (const z of [-3.5, 0.5, 4]) {
      for (const s of [-1, 1]) {
        house.add(box(0.1, 1.35, 1.5, glass, s * (HOUSE.w / 2 + 0.04), y, z, false));
      }
    }
  }
  // Door with a canopy
  house.add(box(2.2, 2.7, 0.14, wood, 0, 0, front + 0.02));
  house.add(box(3.4, 0.18, 1.3, trim, 0, 2.9, front + 0.6));
  scene.add(house);

  // Palm trees
  const trunk = mat('#8a6a48'), leaf = mat('#4f8a4a', { roughness: 0.7 });
  for (const [x, z, h] of [[9.5, 8.5, 6.5], [-9.8, 8.2, 5.6], [10.5, -8, 6]]) {
    const palm = new Group();
    const tr = new Mesh(new CylinderGeometry(0.18, 0.3, h, 8), trunk);
    tr.position.y = h / 2;
    tr.castShadow = true;
    palm.add(tr);
    for (let i = 0; i < 9; i++) {
      const f = new Mesh(new ConeGeometry(0.42, 3.2, 4), leaf);
      f.scale.z = 0.25;
      f.position.set(0, h, 0);
      f.rotation.order = 'YXZ';
      f.rotation.y = (i / 9) * Math.PI * 2;
      f.rotation.x = 1.15 + (i % 2) * 0.35;
      f.translateY(1.5);
      f.castShadow = true;
      palm.add(f);
    }
    palm.position.set(x, 0, z);
    scene.add(palm);
  }

  // Grid pole and the service cable to the meter
  const pole = new Mesh(new CylinderGeometry(0.12, 0.18, 8, 8), mat('#8d8f8c'));
  pole.position.set(POLE_TOP.x, 4, POLE_TOP.z);
  pole.castShadow = true;
  scene.add(pole);
  scene.add(box(2.4, 0.14, 0.14, mat('#6f716e'), POLE_TOP.x, 7.3, POLE_TOP.z));
  const cable = new CatmullRomCurve3([
    POLE_TOP.clone(), new Vector3(-8, 5.5, 13.8), new Vector3(-4.6, 2.6, 12.6), METER.clone().setZ(12.45),
  ]);
  scene.add(new Mesh(new TubeGeometry(cable, 40, 0.03, 5), dark));

  // A parked car for scale
  const car = new Group();
  car.add(box(4.4, 0.8, 1.9, mat('#e8ecef', { metalness: 0.3, roughness: 0.4 }), 0, 0.35, 0));
  car.add(box(2.4, 0.65, 1.7, mat('#9fb4c2', { metalness: 0.2, roughness: 0.3 }), -0.2, 1.15, 0));
  for (const [x, z] of [[-1.4, 0.9], [1.4, 0.9], [-1.4, -0.9], [1.4, -0.9]]) {
    const w = new Mesh(new CylinderGeometry(0.36, 0.36, 0.25, 14), dark);
    w.rotation.x = Math.PI / 2;
    w.position.set(x, 0.36, z);
    car.add(w);
  }
  car.position.set(7, 0, 16.4);
  scene.add(car);
}

// ─── Panels ───────────────────────────────────────────────────────────────────

/** Roof spots for panels, front row first and centre outwards. */
function roofSlots(tilt) {
  const t = (tilt * Math.PI) / 180, depth = PANEL.l * Math.cos(t);
  const pitch = Math.max(depth + 0.6, depth + PANEL.l * Math.sin(t) * 1.6);
  const cols = Math.floor((ROOF.x1 - ROOF.x0) / (PANEL.w + 0.08));
  const span = cols * (PANEL.w + 0.08), slots = [];
  for (let row = 0, z = ROOF.z1 - depth / 2; z - depth / 2 >= ROOF.z0; row++, z -= pitch) {
    const rowSlots = [];
    for (let c = 0; c < cols; c++) {
      const x = -span / 2 + (c + 0.5) * (PANEL.w + 0.08);
      const hit = KEEP_OUT.some((k) => x + 0.6 > k.x0 && x - 0.6 < k.x1 && z + depth / 2 > k.z0 && z - depth / 2 < k.z1);
      if (!hit) rowSlots.push({ x, z });
    }
    rowSlots.sort((a, b) => Math.abs(a.x) - Math.abs(b.x));
    slots.push(...rowSlots);
  }
  return slots;
}
/** One panel on a small rack; origin at its footprint centre on the roof. */
function makePanel(face, tilt) {
  const g = new Group(), t = (tilt * Math.PI) / 180, lift = 0.35 + (PANEL.l / 2) * Math.sin(t);
  const board = new Mesh(new BoxGeometry(PANEL.w, 0.05, PANEL.l), [
    face.frame, face.frame, face.cells, face.back, face.frame, face.frame,
  ]);
  board.rotation.x = t;
  board.position.y = lift;
  board.castShadow = true;
  g.add(board);
  const legH = lift + (PANEL.l / 2) * Math.sin(t) - 0.1;
  const back = new Mesh(new BoxGeometry(0.06, legH, 0.06), face.frame);
  back.position.set(0, legH / 2, -(PANEL.l / 2) * Math.cos(t) + 0.1);
  g.add(back);
  return { group: g, board };
}

// ─── Public API ───────────────────────────────────────────────────────────────

export function createTourScene(container, tagLayer) {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.appendChild(renderer.domElement);

  const scene = new Scene();
  scene.background = skyTexture('#7fb7dc', '#e9f1ee');
  scene.fog = new Fog(new Color('#e4ece8'), 70, 190);
  const camera = new PerspectiveCamera(42, 1, 0.5, 600);

  scene.add(new HemisphereLight('#dcecff', '#c9b18a', 1.15));
  const sunLight = new DirectionalLight('#fff3dc', 2.4);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  Object.assign(sunLight.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 140 });
  sunLight.shadow.bias = -0.0004;
  scene.add(sunLight, sunLight.target);
  const sunBall = new Mesh(new SphereGeometry(2.2, 24, 16), new MeshBasicMaterial({ color: '#ffe4a3' }));
  const halo = glowSprite('rgba(255,214,130,0.85)', 18);
  sunBall.add(halo);
  scene.add(sunBall);
  /** Sun at fraction f of the day (0 sunrise in the east, 1 sunset in the west). */
  const setSun = (f) => {
    const a = Math.PI * f;
    sunBall.position.set(60 * Math.cos(a), 6 + 48 * Math.sin(a), 22 + 28 * Math.sin(a));
    sunLight.position.copy(sunBall.position).multiplyScalar(0.6);
    sunLight.intensity = 0.6 + 2 * Math.sin(a);
  };
  /**
   * The sun ball the customer sees: during the day animation it sweeps across the sky behind
   * the house as seen from the camera (the light itself keeps the real east → south → west path).
   */
  const showSunInSky = (f) => {
    const a = Math.PI * f, back = tmpA.copy(cam.at).sub(camera.position).setY(0).normalize();
    const right = tmpB.set(-back.z, 0, back.x);
    sunBall.position.copy(cam.at).addScaledVector(back, 45).addScaledVector(right, -34 * Math.cos(a));
    sunBall.position.y = 10 + 16 * Math.sin(a);
  };
  const tmpA = new Vector3(), tmpB = new Vector3();
  setSun(0.62);

  buildWorld(scene);

  // Panels
  const face = { cells: mat('#ffffff', { map: cellTexture(), roughness: 0.3, metalness: 0.35 }), frame: mat('#c3c9cf', { metalness: 0.6, roughness: 0.4 }), back: mat('#e9ecef') };
  face.cells.emissive = new Color('#6fa8ff');
  face.cells.emissiveIntensity = 0;
  const panelRoot = new Group();
  panelRoot.position.y = HOUSE.h + 0.23;
  scene.add(panelRoot);
  let drops = [], panelCentre = new Vector3(0, HOUSE.h + 1, 2);

  // Energy dots: roof → meter and meter → grid
  const toHome = new CatmullRomCurve3([new Vector3(0, 8.6, 3), new Vector3(-2, 8.2, 6.9), new Vector3(-3.3, 4, 9), new Vector3(-3.3, 2, 12)]);
  const toGrid = new CatmullRomCurve3([METER.clone().setZ(12.45), new Vector3(-4.6, 2.6, 12.6), new Vector3(-8, 5.5, 13.8), POLE_TOP.clone()]);
  const dots = [];
  for (let i = 0; i < 26; i++) {
    const s = glowSprite(i < 18 ? 'rgba(255,180,60,1)' : 'rgba(120,170,255,1)', i < 18 ? 0.9 : 0.75);
    s.visible = false;
    dots.push({ s, curve: i < 18 ? toHome : toGrid, off: (i % (i < 18 ? 18 : 8)) / (i < 18 ? 18 : 8) });
    scene.add(s);
  }

  // Floating HTML labels
  const anchors = { house: new Vector3(0, HOUSE.h + 3.5, 0), meter: METER.clone().setY(2.5), panels: panelCentre, sun: sunBall.position, grid: POLE_TOP.clone().setY(9) };
  const tags = {};
  function tag(id, text, kind = '') {
    let el = tags[id];
    if (!el) {
      el = tags[id] = document.createElement('div');
      el.className = 'tour-tag ' + kind;
      tagLayer.appendChild(el);
    }
    if (text) el.textContent = text;
    el.classList.toggle('show', !!text);
  }

  // Camera flight
  const cam = { from: null, to: null, t0: 0, dur: 1, pos: new Vector3(), at: new Vector3(), orbit: false };
  const lerpView = (v) => ({ pos: new Vector3(...v.pos), at: new Vector3(...v.at) });
  function view(name) {
    const v = VIEWS[name] || VIEWS.intro, to = lerpView(v);
    cam.orbit = !!v.orbit;
    if (!cam.from || reduced()) {
      cam.pos.copy(to.pos);
      cam.at.copy(to.at);
      cam.to = to;
      cam.from = { pos: to.pos.clone(), at: to.at.clone() };
      cam.t0 = -1;
      return;
    }
    cam.from = { pos: camera.position.clone(), at: cam.at.clone() };
    cam.to = to;
    cam.t0 = performance.now();
    cam.dur = 1700;
  }

  let lastLayout = '';
  function placePanels(n, tilt, az) {
    const key = `${n}|${tilt}|${az}`;
    if (key === lastLayout) return drops.length;
    lastLayout = key;
    panelRoot.clear();
    drops = [];
    const slots = roofSlots(tilt).slice(0, Math.max(0, n)), now = performance.now();
    slots.forEach((s, i) => {
      const { group } = makePanel(face, tilt);
      group.rotation.y = (-az * Math.PI) / 180;
      group.position.set(s.x, 0, s.z);
      panelRoot.add(group);
      drops.push({ g: group, t0: now + (reduced() ? 0 : i * 70), dur: reduced() ? 1 : 520 });
    });
    if (slots.length) {
      const zs = slots.map((s) => s.z);
      panelCentre.set(0, HOUSE.h + 2.4, (Math.min(...zs) + Math.max(...zs)) / 2);
    }
    return slots.length;
  }

  let day = { on: false, t0: 0 };
  function sunDay(on) {
    day = { on, t0: performance.now() };
    dots.forEach((d) => (d.s.visible = on));
    if (!on) {
      setSun(0.62);
      face.cells.emissiveIntensity = 0;
    }
  }

  // Resize & render loop
  function resize() {
    const w = container.clientWidth || innerWidth, h = container.clientHeight || innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Keep the house framed on tall phone screens and leave room for the side panel on desktop.
    camera.fov = w / h < 0.9 ? 58 : 42;
    camera.setViewOffset(w, h, w > 760 ? (document.dir === 'rtl' ? -1 : 1) * w * 0.16 : 0, 0, w, h);
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);
  new ResizeObserver(resize).observe(container);
  resize();

  const tmp = new Vector3();
  function frame(now) {
    // Camera
    if (cam.to) {
      let k = cam.t0 < 0 ? 1 : Math.min(1, (now - cam.t0) / cam.dur);
      k = ease(k);
      const pos = tmp.copy(cam.from.pos).lerp(cam.to.pos, k);
      cam.at.copy(cam.from.at).lerp(cam.to.at, k);
      if (cam.orbit && !reduced()) {
        const a = Math.sin(now / 9000) * 0.22, x = pos.x, z = pos.z;
        pos.set(x * Math.cos(a) - z * Math.sin(a), pos.y, x * Math.sin(a) + z * Math.cos(a));
      }
      camera.position.copy(pos);
      camera.lookAt(cam.at);
    }
    // Panels dropping into place
    for (const d of drops) {
      const k = Math.min(1, Math.max(0, (now - d.t0) / d.dur));
      d.g.visible = now >= d.t0;
      d.g.position.y = (1 - ease(k)) * 5;
    }
    // Day cycle with energy flow
    if (day.on) {
      const f = ((now - day.t0) / 9000) % 1;
      setSun(f);
      showSunInSky(f);
      const strength = Math.max(0, Math.sin(Math.PI * f));
      face.cells.emissiveIntensity = 0.22 * strength;
      for (const d of dots) {
        const u = (d.off + now / (d.curve === toHome ? 2600 : 3400)) % 1;
        d.s.position.copy(d.curve.getPointAt(u));
        d.s.material.opacity = strength * (d.curve === toGrid ? 0.8 : 1);
      }
    }
    renderer.render(scene, camera);
    // Labels follow their anchors
    const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight;
    const rect = renderer.domElement.getBoundingClientRect();
    for (const [id, el] of Object.entries(tags)) {
      const p = tmp.copy(anchors[id]).project(camera);
      el.style.transform = `translate(${rect.left + (p.x * 0.5 + 0.5) * w}px, ${rect.top + (-p.y * 0.5 + 0.5) * h}px) translate(-50%, -100%)`;
      if (p.z > 1) el.classList.remove('show');
    }
    requestAnimationFrame(frame);
  }
  view('intro');
  requestAnimationFrame(frame);
  return { view, placePanels, sunDay, tag, resize, capacity: (tilt) => roofSlots(tilt).length };
}
