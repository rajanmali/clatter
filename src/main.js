import { gridFor, circleMask, contrastCurve, percentiles, followRange, normalise, tiltTargets, stepSprings, pentatonicFreq, pickMoving, motionEnergy } from "./core.js";
import { openCamera, createDemoSource, createSampler } from "./camera.js";
import { createScene } from "./scene.js";
import { createAudio } from "./audio.js";
import { MATERIALS } from "./materials.js";

const SPRING = { stiffness: 170, damping: 8.5, coupling: 120 }; // coupling is higher now that tiles are small, so ripples still travel
const CONTRAST = 0.85; // 0..1, how strongly mid-tones are pushed apart
const CLACK_THRESHOLD = 0.9; // tile speed (rad/s) needed to be heard
const CLACK_COOLDOWN = 0.25; // seconds before the same tile can sound again
const CLACK_MAX_RATE = 8; // at most this many individual clacks per second, however busy
const ENERGY_FLOOR = 0.08; // below this mean speed (camera noise) the surface counts as still
const ENERGY_FULL = 2.0; // mean tile speed that counts as "everything is moving"
const SERVO_THRESHOLD = 0.35; // a tile this slow can still tick
const SERVO_COOLDOWN = 0.05;
const SERVO_MAX_RATE = 70; // ticks per second at full motion: a dense, soft patter
const NOTES = 8; // eight pentatonic steps (about 1.6 octaves) across the width

const audio = createAudio();
let servoBudget = 0;
let clackBudget = 0; // fractional clacks owed, so a rate in clacks per second works at any frame rate

const $ = (id) => document.getElementById(id);
const canvas = $("stage");
const overlay = $("overlay");
const message = $("message");
const hint = $("hint");
const settingsBtn = $("settings");
const panel = $("panel");
const optSound = $("opt-sound");
const optLight = $("opt-light");
const optDemo = $("opt-demo");

let materialName = "wood";
try {
  const saved = localStorage.getItem("clatter.material");
  if (saved && MATERIALS[saved]) materialName = saved;
} catch {
  /* storage can be blocked; the default is fine */
}
for (const r of document.querySelectorAll('input[name="material"]')) r.checked = r.value === materialName;
audio.setMaterial(materialName);

let source = null;
let engine = null;
const light = { x: 0, y: 0, tx: 0, ty: 0 };
const home = { x: 0, y: 0 }; // where the light rests unless the user takes control
let followLight = false; // off until the user turns it on in the settings panel
let usingTilt = false;

function build() {
  engine?.dispose();
  const { cols, rows } = gridFor(window.innerWidth, window.innerHeight);
  const mask = circleMask(cols, rows);
  const view = createScene(canvas, cols, rows, materialName, mask.cells);
  const n = cols * rows;
  engine = {
    cols,
    rows,
    view,
    active: mask.active,
    cells: mask.cells,
    inCircle: new Float32Array(mask.count), // luma of just the tiles in the circle, for the range
    sampler: createSampler(cols, rows),
    pos: new Float32Array(n * 2),
    vel: new Float32Array(n * 2),
    target: new Float32Array(n * 2),
    until: new Float32Array(n), // per-tile clack cooldown
    untilServo: new Float32Array(n),
    range: { lo: 0.1, hi: 0.9 },
    pct: [0, 1],
    dispose: () => view.dispose(),
  };
  // rest with the light up and to the left, like a window
  home.x = -view.radius * 0.35;
  home.y = view.radius * 0.4;
  light.tx = light.x = home.x;
  light.ty = light.y = home.y;
}

function releaseLight() {
  light.tx = home.x;
  light.ty = home.y;
}

function setLightFromPointer(clientX, clientY) {
  if (!engine || !followLight || usingTilt) return;
  const v = engine.view;
  light.tx = (clientX / window.innerWidth - 0.5) * 2 * v.halfW;
  light.ty = -(clientY / window.innerHeight - 0.5) * 2 * v.halfH;
}

function onOrientation(ev) {
  if (!engine || !followLight || ev.gamma == null || ev.beta == null) return;
  usingTilt = true;
  const v = engine.view;
  const clamp = (x) => Math.max(-1, Math.min(1, x));
  light.tx = clamp(ev.gamma / 30) * v.halfW;
  light.ty = clamp(-(ev.beta - 50) / 30) * v.halfH;
}

let tiltListening = false;
async function enableTilt() {
  const D = window.DeviceOrientationEvent;
  if (!D || tiltListening) return;
  try {
    // iOS asks for permission, and only from a user gesture (the switch click)
    if (typeof D.requestPermission === "function") {
      if ((await D.requestPermission()) !== "granted") return;
    }
    window.addEventListener("deviceorientation", onOrientation);
    tiltListening = true;
  } catch {
    /* tilt is optional */
  }
}

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  if (!engine || !source) return;
  const dt = (now - last) / 1000;
  last = now;
  source.update(now / 1000);
  const luma = engine.sampler.sample(source);

  // work out the dark and bright ends from the tiles that are actually in the circle
  const { cells, inCircle } = engine;
  for (let k = 0; k < cells.length; k++) inCircle[k] = luma[cells[k]];
  percentiles(inCircle, 0.05, 0.95, engine.pct);
  followRange(engine.range, engine.pct[0], engine.pct[1], 0.05);
  const { lo, hi } = engine.range;
  const bright = luma; // normalise in place
  for (let k = 0; k < cells.length; k++) {
    const i = cells[k];
    bright[i] = contrastCurve(normalise(bright[i], lo, hi), CONTRAST); // S-curve keeps facial features apart
  }

  const ease = 1 - Math.exp(-dt * 8);
  light.x += (light.tx - light.x) * ease;
  light.y += (light.ty - light.y) * ease;

  const v = engine.view;
  tiltTargets(bright, engine.cols, engine.rows, v.tile, light, (MATERIALS[materialName] ?? MATERIALS.wood).tilt, engine.target, engine.active);
  stepSprings(engine.pos, engine.vel, engine.target, engine.cols, engine.rows, dt, SPRING, engine.active);
  v.render(engine.pos, light.x, light.y);

  // sound: a wave-like swell for the whole surface, plus a few individual clacks
  const n = engine.cols * engine.rows;
  const energy = motionEnergy(engine.vel, n, cells.length);
  const level = Math.max(0, Math.min(1, (energy - ENERGY_FLOOR) / (ENERGY_FULL - ENERGY_FLOOR)));
  audio.swell(level);
  servoBudget = Math.min(8, servoBudget + level * SERVO_MAX_RATE * dt);
  while (servoBudget >= 1) {
    servoBudget -= 1;
    const j = pickMoving(engine.vel, n, engine.untilServo, now / 1000, SERVO_THRESHOLD);
    if (j < 0) break;
    engine.untilServo[j] = now / 1000 + SERVO_COOLDOWN;
    const speed = Math.hypot(engine.vel[2 * j], engine.vel[2 * j + 1]);
    audio.servo(((j % engine.cols) / Math.max(1, engine.cols - 1)) * 1.8 - 0.9, Math.min(1, 0.3 + speed / 4));
  }
  clackBudget = Math.min(2, clackBudget + Math.min(CLACK_MAX_RATE, level * 14) * dt);
  while (clackBudget >= 1) {
    clackBudget -= 1;
    const i = pickMoving(engine.vel, n, engine.until, now / 1000, CLACK_THRESHOLD);
    if (i < 0) break;
    engine.until[i] = now / 1000 + CLACK_COOLDOWN;
    const col = i % engine.cols;
    const speed = Math.hypot(engine.vel[2 * i], engine.vel[2 * i + 1]);
    audio.clack(pentatonicFreq(Math.floor((col / engine.cols) * NOTES), audio.baseHz), (col / Math.max(1, engine.cols - 1)) * 1.4 - 0.7, Math.min(1, 0.35 + speed / 5));
  }
}

function flash(text, ms = 6000) {
  hint.textContent = text;
  hint.hidden = false;
  clearTimeout(flash.timer);
  flash.timer = setTimeout(() => (hint.hidden = true), ms);
}

/** Open the camera or the demo. Returns true if it worked. */
async function start(useDemo) {
  message.textContent = "";
  let next;
  try {
    next = useDemo ? createDemoSource() : await openCamera();
  } catch (err) {
    const text =
      err?.name === "NotAllowedError"
        ? "Camera permission was denied. You can allow it in your browser settings, or try the demo."
        : `Could not open the camera. ${err?.message ?? ""}`.trim();
    if (overlay.hidden) flash(text);
    else {
      message.textContent = text;
      $("demo").hidden = false;
    }
    return false;
  }
  source?.stop();
  source = next;
  const first = !overlay.hidden;
  overlay.hidden = true;
  settingsBtn.hidden = false;
  optDemo.checked = source.kind === "demo";
  if (first) flash("Move to ripple the tiles. Open the settings (top right) to move the light yourself.");
  return true;
}

$("begin").addEventListener("click", () => {
  audio.resume(); // needs a user gesture
  start(false);
});
$("demo").addEventListener("click", () => {
  audio.resume();
  start(true);
});

// settings panel
function setPanel(open) {
  panel.hidden = !open;
  settingsBtn.setAttribute("aria-expanded", String(open));
  if (open) optSound.focus();
}
settingsBtn.addEventListener("click", () => setPanel(panel.hidden));
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !panel.hidden) {
    setPanel(false);
    settingsBtn.focus();
  }
});
document.addEventListener("pointerdown", (e) => {
  if (!panel.hidden && !panel.contains(e.target) && !settingsBtn.contains(e.target)) setPanel(false);
});

optSound.addEventListener("change", () => {
  audio.resume();
  audio.setMuted(!optSound.checked);
});
optLight.addEventListener("change", () => {
  followLight = optLight.checked;
  if (followLight) enableTilt(); // permission prompt on iOS, from this click
  else {
    usingTilt = false;
    releaseLight();
  }
});
for (const r of document.querySelectorAll('input[name="material"]')) {
  r.addEventListener("change", () => {
    materialName = r.value;
    engine?.view.setMaterial(materialName);
    audio.setMaterial(materialName); // each material has its own sound
    try {
      localStorage.setItem("clatter.material", materialName);
    } catch {
      /* not saved, still applied */
    }
  });
}
optDemo.addEventListener("change", async () => {
  const wantDemo = optDemo.checked;
  if (!(await start(wantDemo))) optDemo.checked = !wantDemo;
});

window.addEventListener("pointermove", (e) => setLightFromPointer(e.clientX, e.clientY));
window.addEventListener("pointerdown", (e) => {
  if (panel.hidden || panel.contains(e.target)) return;
  setLightFromPointer(e.clientX, e.clientY);
});

let resizeTimer;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(build, 200);
});

build();
requestAnimationFrame(frame);

// ?demo skips the prompt, handy for testing without a camera
if (new URLSearchParams(location.search).has("demo")) start(true);

if (new URLSearchParams(location.search).has("debug")) window.__clatter = { audio, light, home, energy: () => motionEnergy(engine.vel, engine.cols * engine.rows, engine.cells.length), engine: () => engine };
