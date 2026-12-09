import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';

/* ============================================================================
   TWEAK ME uwu ;33   all da knobs live here >_<
   ============================================================================ */

const MODEL_URL = 'background.glb';
const BG_COLOR = 0x0b0b0d;             // off-black. keep in sync wif --bg in style.css ;33

// ---- model placement ----
const MODEL_DISTANCE = 6.5;              // how far IN FRONT of da camera da model sits (world units). smaller = closer & bigger uwu
const MODEL_SIZE = 6;                  // da biggest side of da model gets scaled to this. 0 = keep da original scale from blender
const MODEL_SCROLL_SPEED = 1;          // 1 = scrolls exactly wif da page text, <1 = slower (parallax), >1 = faster >_<

// ---- wireframe look ----
const WIRE_STYLE = 'triangles';        // 'triangles' = every triangle edge | 'edges' = only sharp edges (cleaner for hard-surface stuff)
const WIRE_OPACITY = 0.85;
const EDGE_ANGLE_DEG = 25;             // only used wif 'edges' style

// ---- sway ----
const SWAY_SPEED = 0.35;
const SWAY_ROT = 0.12;                 // radians
const SWAY_POS = 0.18;                 // world units
const MOUSE_PARALLAX = 1;              // 0 = off
const SCROLL_DAMPING = 14;             // higher = tighter wif da scrollbar, lower = floatier. (>_<)

// ---- fading (units = viewport heights scrolled) ----
const FADE_START = 2 / 3;              // model starts fading after ~2/3 of a screen of scrolling
const FADE_LENGTH = 0.6;               // ...and is fully gone after this much more. graph fades in over da same range
const INTRO_SECONDS = 2.2;             // model fade-in on page load

// ---- price dots ----
// hard-coded sums in euro, one per point (point1 ... point12). edit by hand whenever ;33
const PRICES = [1840, 420, 7250, 135, 2960, 9800, 610, 3475, 5120, 240, 8390, 1075];
// (dot size, line height + shadows live in style.css: --dot / --lift on .tag ;33)

// ---- sum animation: 0 -> sum -> a few wobbles around da sum -> 0 -> repeat ----
const SUM_COUNT_SECONDS = 1;           // how long each count up/down takes
const SUM_HOLD_SECONDS = [2, 3.5];     // random hold range [min, max] after every count
const SUM_WANDER = 500;                // wobble targets are predefined sum +/- this many euro (never below 1 uwu)
const SUM_CHANGES = [2, 3];            // how many wobbles per cycle [min, max]
const SUM_ZERO_HOLD = 1;               // hold at zero before restarting
const SUM_STAGGER = 4;                 // each point starts after a random 0..N seconds so they're not in unison ;33
const SUM_START_FULL = 0.5;            // chance (0..1) that a point is ALREADY showing its full sum at page load uwu

// ---- 3d graph ----
const GRAPH_SEED = 1337;               // change for a different random graph uwu
const GRAPH_POINTS_PER_SCREEN = 40;    // density: points per screen-height of scrolling
const GRAPH_LINKS = 3;                 // each point connects to its N nearest neighbours
const GRAPH_DEPTH_NEAR = 5;            // graph lives between these distances in front of da camera
const GRAPH_DEPTH_FAR = 18;
const GRAPH_DEPTH_REF = 11;            // depth at which graph scrolls 1:1 wif da page
const GRAPH_SCROLL_SPEED = 1;
const GRAPH_JITTER = 0.45;             // how far points wander (world units)
const GRAPH_JITTER_SPEED = 1;          // 1 = slow & dreamy, bigger = twitchier
const GRAPH_POINT_SIZE = 0.42;
const GRAPH_LINE_OPACITY = 0.4;

/* ============================================================================
   helpers
   ============================================================================ */

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smoothstep = (t) => t * t * (3 - 2 * t);
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

// seeded rng so da "random" graph stays da same every reload uwu
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MOTION = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.25 : 1;
const euro = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

document.documentElement.classList.add('js');

/* ============================================================================
   renderer / scene / camera
   ============================================================================ */

const canvas = document.getElementById('bg');
const labelsEl = document.getElementById('labels');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(BG_COLOR, 1);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(BG_COLOR, 9, 26);   // far graph nodes melt into da dark >_<

const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
scene.add(camera);

// how tall (world units) is da view at a given distance from da camera
const visibleHeight = (dist) => 2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));

/* ============================================================================
   glow textures (drawn wif canvas 2d, no image files needed uwu)
   ============================================================================ */

function makeGlowTexture() {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grad.addColorStop(0.0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.1, 'rgba(255,255,255,1)');
  grad.addColorStop(0.16, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.14)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const glowTex = makeGlowTexture();

/* ============================================================================
   da model (wireframe + price dots)
   ============================================================================ */

// rig = da thing we move/sway. da loaded model sits inside it, centered ;33
const rig = new THREE.Group();
scene.add(rig);

const wireMat = new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, depthWrite: false, fog: false });
const edgeMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, fog: false });
const hiddenMat = new THREE.MeshBasicMaterial({ visible: false });

const spots = [];       // { obj, el, amtEl, shown, anim } one per pointN
let modelLoadedAt = null;

// fallback if background.glb can't be loaded, so da page still looks alive >_<
function makePlaceholder() {
  const g = new THREE.Group();
  const geo = new THREE.TorusKnotGeometry(2, 0.65, 220, 28);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
  mesh.name = 'background';
  g.add(mesh);
  const p = geo.attributes.position;
  for (let i = 1; i <= 12; i++) {
    const e = new THREE.Object3D();
    e.name = 'point' + i;
    const v = Math.floor((i / 12) * (p.count - 1));
    e.position.set(p.getX(v), p.getY(v), p.getZ(v));
    mesh.add(e);
  }
  return g;
}

const rnd = (a, b) => a + Math.random() * (b - a);

// one cycle = count up to da sum, a few wobbles, count back to 0. each step = { to, dur, hold } ;33
function buildSumSteps(base) {
  const steps = [{ to: base, dur: SUM_COUNT_SECONDS, hold: rnd(...SUM_HOLD_SECONDS) }];
  const changes = SUM_CHANGES[0] + Math.floor(Math.random() * (SUM_CHANGES[1] - SUM_CHANGES[0] + 1));
  for (let i = 0; i < changes; i++) {
    steps.push({
      to: Math.max(1, Math.round(base + rnd(-SUM_WANDER, SUM_WANDER))),
      dur: SUM_COUNT_SECONDS,
      hold: rnd(...SUM_HOLD_SECONDS),
    });
  }
  steps.push({ to: 0, dur: SUM_COUNT_SECONDS, hold: SUM_ZERO_HOLD });
  return steps;
}

function sumValueAt(a, t) {
  let e = t - a.start;
  if (e < 0) return 0;                       // still waiting for our staggered start
  for (;;) {
    const s = a.steps[a.idx];
    if (e < s.dur) return a.from + (s.to - a.from) * easeOutCubic(e / s.dur);
    if (e < s.dur + s.hold) return s.to;
    const used = s.dur + s.hold;             // step finished, move on (loop handles big dt after tab sleep >_<)
    a.start += used; e -= used; a.from = s.to; a.idx++;
    if (a.idx >= a.steps.length) { a.idx = 0; a.steps = buildSumSteps(a.base); }
  }
}

function makeSpot(obj, n) {
  const base = PRICES[n - 1] ?? 100 + Math.round(Math.random() * 9900);

  const el = document.createElement('div');
  el.className = 'tag';
  el.innerHTML = '<span class="line"></span><span class="dot"></span><span class="amt"></span>';
  labelsEl.appendChild(el);
  const amtEl = el.querySelector('.amt');
  amtEl.textContent = euro.format(0);

  const anim = { base, steps: buildSumSteps(base), idx: 0, from: 0, start: clock.elapsedTime + Math.random() * SUM_STAGGER };
  let shown = 0;

  // some points start at da full sum: skip da count-up, just hold for a random while before da cycle goes on ;33
  if (Math.random() < SUM_START_FULL) {
    anim.steps[0] = { to: base, dur: 0, hold: rnd(0.3, SUM_HOLD_SECONDS[1]) };
    anim.from = base;
    anim.start = clock.elapsedTime;
    shown = base;
    amtEl.textContent = euro.format(base);
  }
  return { obj, el, amtEl, shown, anim };
}

async function loadModel() {
  let root;
  try {
    root = (await new GLTFLoader().loadAsync(MODEL_URL)).scene;
  } catch (err) {
    console.warn(`couldn't load ${MODEL_URL} (>_<) using a placeholder knot instead. ` +
      `(opening index.html via file:// won't work, run a local server!)`, err);
    root = makePlaceholder();
  }

  if (!root.getObjectByName('background')) console.warn('no object called "background" in da model (>_<) wireframing every mesh anyway');

  // turn every mesh into white wireframe. collect first, then edit, so we don't mutate while traversing ;33
  const meshes = [];
  root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  for (const m of meshes) {
    if (WIRE_STYLE === 'edges') {
      m.add(new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, EDGE_ANGLE_DEG), edgeMat));
      m.material = hiddenMat;
    } else {
      m.material = wireMat;
    }
  }

  // normalize size + center it at da rig origin
  if (MODEL_SIZE > 0) {
    const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
    root.scale.multiplyScalar(MODEL_SIZE / Math.max(size.x, size.y, size.z));
  }
  const center = new THREE.Box3().setFromObject(root).getCenter(new THREE.Vector3());
  root.position.sub(center);
  rig.add(root);

  // find da empties point1 ... point12
  for (let i = 1; i <= 12; i++) {
    const obj = root.getObjectByName('point' + i);
    if (!obj) { console.warn(`no "point${i}" found (>_<)`); continue; }
    spots.push(makeSpot(obj, i));
  }

  modelLoadedAt = clock.elapsedTime;
}

/* ============================================================================
   da 3d graph
   ============================================================================ */

const graph = {
  n: 0, norm: null, base: null, phase: null, freq: null,
  pos: null, linePos: null, edges: [],
  group: new THREE.Group(), points: null, lines: null, travel: 0,
};
scene.add(graph.group);

// (re)computes where each node lives. depends on screen size + page length so da graph covers da whole scroll ;33
function layoutGraph() {
  if (!graph.norm) return;
  const visH = visibleHeight(GRAPH_DEPTH_REF);
  const visW = visH * camera.aspect;
  const totalVH = Math.max(0, (document.documentElement.scrollHeight - window.innerHeight) / window.innerHeight);
  graph.travel = totalVH * visH * GRAPH_SCROLL_SPEED;

  for (let i = 0; i < graph.n; i++) {
    const nx = graph.norm[i * 3], ny = graph.norm[i * 3 + 1], nz = graph.norm[i * 3 + 2];
    graph.base[i * 3] = nx * visW * 0.6;
    graph.base[i * 3 + 1] = visH * 0.8 - ny * (graph.travel + visH * 1.6);
    graph.base[i * 3 + 2] = -(GRAPH_DEPTH_NEAR + nz * (GRAPH_DEPTH_FAR - GRAPH_DEPTH_NEAR));
  }
}

function buildGraph() {
  const totalVH = Math.max(0, (document.documentElement.scrollHeight - window.innerHeight) / window.innerHeight);
  const n = Math.min(700, Math.round((totalVH + 1.5) * GRAPH_POINTS_PER_SCREEN));
  const rand = mulberry32(GRAPH_SEED);

  graph.n = n;
  graph.norm = new Float32Array(n * 3);
  graph.base = new Float32Array(n * 3);
  graph.phase = new Float32Array(n * 3);
  graph.freq = new Float32Array(n * 3);
  graph.pos = new Float32Array(n * 3);

  for (let i = 0; i < n; i++) {
    graph.norm[i * 3] = rand() * 2 - 1;
    graph.norm[i * 3 + 1] = rand();
    graph.norm[i * 3 + 2] = rand();
    for (let k = 0; k < 3; k++) {
      graph.phase[i * 3 + k] = rand() * Math.PI * 2;
      graph.freq[i * 3 + k] = 0.35 + rand() * 0.5;   // rad/s, periods of ~7-18s, nice n slow uwu
    }
  }
  layoutGraph();

  // connect each point to its k nearest neighbours (deduped)
  const seen = new Set();
  for (let i = 0; i < n; i++) {
    const best = [];   // [{j, d}] sorted, max GRAPH_LINKS long
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const dx = graph.base[i * 3] - graph.base[j * 3];
      const dy = graph.base[i * 3 + 1] - graph.base[j * 3 + 1];
      const dz = graph.base[i * 3 + 2] - graph.base[j * 3 + 2];
      const d = dx * dx + dy * dy + dz * dz;
      if (best.length < GRAPH_LINKS || d < best[best.length - 1].d) {
        best.push({ j, d });
        best.sort((a, b) => a.d - b.d);
        if (best.length > GRAPH_LINKS) best.pop();
      }
    }
    for (const { j } of best) {
      const key = i < j ? i * n + j : j * n + i;
      if (!seen.has(key)) { seen.add(key); graph.edges.push(i, j); }
    }
  }
  graph.linePos = new Float32Array((graph.edges.length / 2) * 6);

  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(graph.pos, 3).setUsage(THREE.DynamicDrawUsage));
  graph.points = new THREE.Points(pGeo, new THREE.PointsMaterial({
    map: glowTex, size: GRAPH_POINT_SIZE, sizeAttenuation: true, color: 0xffffff,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));

  const lGeo = new THREE.BufferGeometry();
  lGeo.setAttribute('position', new THREE.BufferAttribute(graph.linePos, 3).setUsage(THREE.DynamicDrawUsage));
  graph.lines = new THREE.LineSegments(lGeo, new THREE.LineBasicMaterial({
    color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));

  // da positions change every frame so da default bounding sphere would be wrong >_<
  graph.points.frustumCulled = false;
  graph.lines.frustumCulled = false;
  graph.group.add(graph.lines, graph.points);
}

// smooth slow wandering: two sines per axis wif unrelated freqs = looks random but never snaps ;33
function updateGraph(t) {
  const A = GRAPH_JITTER * MOTION;
  const s = GRAPH_JITTER_SPEED;
  const { base, pos, phase, freq, edges, linePos } = graph;

  for (let i = 0; i < pos.length; i++) {
    const w = t * s * freq[i];
    pos[i] = base[i] + A * (Math.sin(w + phase[i]) + 0.5 * Math.sin(w * 2.31 + phase[i] * 1.7));
  }
  for (let e = 0; e < edges.length; e += 2) {
    const a = edges[e] * 3, b = edges[e + 1] * 3, o = e * 3;
    linePos[o] = pos[a];     linePos[o + 1] = pos[a + 1]; linePos[o + 2] = pos[a + 2];
    linePos[o + 3] = pos[b]; linePos[o + 4] = pos[b + 1]; linePos[o + 5] = pos[b + 2];
  }
  graph.points.geometry.attributes.position.needsUpdate = true;
  graph.lines.geometry.attributes.position.needsUpdate = true;
}

/* ============================================================================
   resize / input
   ============================================================================ */

function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);          // false = css decides da canvas size ;33
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  layoutGraph();
}

const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
window.addEventListener('pointermove', (e) => {
  mouse.tx = (e.clientX / window.innerWidth) * 2 - 1;
  mouse.ty = (e.clientY / window.innerHeight) * 2 - 1;
});
window.addEventListener('resize', onResize);
window.addEventListener('load', layoutGraph);   // fonts/images can change da page height uwu
// da page height changes when faq items open etc, keep da graph spanning da whole scroll ;33
new ResizeObserver(layoutGraph).observe(document.body);

// footer links are placeholders for now: do nothing (>_<)
document.querySelectorAll('a[href="#"]').forEach((a) => a.addEventListener('click', (e) => e.preventDefault()));

// reveal text as it scrolls into view
const io = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
}, { threshold: 0.15 });
document.querySelectorAll('.reveal').forEach((el) => io.observe(el));

/* ============================================================================
   main loop
   ============================================================================ */

const clock = new THREE.Clock();
const tmp = new THREE.Vector3();
let smoothSV = window.scrollY / window.innerHeight;   // scroll in viewport-heights, smoothed

function frame() {
  requestAnimationFrame(frame);

  const dt = Math.min(clock.getDelta(), 0.1);
  const t = clock.elapsedTime;

  // scroll (in viewport heights), wif a tiny bit of smoothing
  const rawSV = window.scrollY / window.innerHeight;
  smoothSV += (rawSV - smoothSV) * (1 - Math.exp(-SCROLL_DAMPING * dt));
  const sv = smoothSV;

  // mouse parallax
  const mk = 1 - Math.exp(-4 * dt);
  mouse.x += (mouse.tx - mouse.x) * mk;
  mouse.y += (mouse.ty - mouse.y) * mk;

  // fade: model out / graph in ;33
  const f = smoothstep(clamp01((sv - FADE_START) / FADE_LENGTH));
  const intro = modelLoadedAt === null ? 0 : easeOutCubic(clamp01((t - modelLoadedAt) / INTRO_SECONDS));
  const modelAlpha = (1 - f) * intro;
  const graphAlpha = f;

  // camera drifts down da graph as da page scrolls, plus a lil mouse tilt for parallax uwu
  camera.position.y = -sv * visibleHeight(GRAPH_DEPTH_REF) * GRAPH_SCROLL_SPEED;
  camera.rotation.set(-mouse.y * 0.03 * MOUSE_PARALLAX, -mouse.x * 0.05 * MOUSE_PARALLAX, 0);

  // da model rig: scrolls up wif da page + sways. (positioned relative to camera height, NOT rotated wif it)
  const sw = SWAY_SPEED, m = MOTION;
  rig.position.set(
    Math.sin(t * sw * 0.7) * SWAY_POS * m,
    camera.position.y + sv * visibleHeight(MODEL_DISTANCE) * MODEL_SCROLL_SPEED + Math.sin(t * sw * 1.3) * SWAY_POS * 0.6 * m,
    -MODEL_DISTANCE
  );
  rig.rotation.set(
    Math.sin(t * sw * 0.8) * SWAY_ROT * 0.4 * m,
    Math.sin(t * sw) * SWAY_ROT * m,
    Math.sin(t * sw * 0.55 + 1) * SWAY_ROT * 0.25 * m
  );

  wireMat.opacity = WIRE_OPACITY * modelAlpha;
  edgeMat.opacity = WIRE_OPACITY * modelAlpha;
  rig.visible = modelAlpha > 0.003;

  scene.updateMatrixWorld(true);   // so world positions of da empties are fresh before we read them

  // dots + labels + animated sums
  const w = window.innerWidth, h = window.innerHeight;
  for (const s of spots) {
    const shown = Math.round(sumValueAt(s.anim, t));
    if (shown !== s.shown) { s.shown = shown; s.amtEl.textContent = euro.format(shown); }

    if (!rig.visible) { s.el.style.opacity = '0'; continue; }

    s.obj.getWorldPosition(tmp);
    tmp.project(camera);
    const sx = Math.round((tmp.x * 0.5 + 0.5) * w);   // whole pixels = crisp dot + dashed line uwu
    const sy = Math.round((-tmp.y * 0.5 + 0.5) * h);
    const onScreen = tmp.z < 1 && sx > -60 && sx < w + 60 && sy > -120 && sy < h + 40;
    s.el.style.opacity = onScreen ? modelAlpha.toFixed(3) : '0';
    s.el.style.transform = `translate(${sx}px, ${sy}px)`;
  }

  // graph
  graph.group.visible = graphAlpha > 0.003;
  if (graph.group.visible) {
    graph.points.material.opacity = graphAlpha;
    graph.lines.material.opacity = graphAlpha * GRAPH_LINE_OPACITY;
    updateGraph(t);
  }

  renderer.render(scene, camera);
}

/* ============================================================================
   go go go >_<
   ============================================================================ */

onResize();
buildGraph();
loadModel();
frame();
