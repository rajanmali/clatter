import { gridFor, percentiles, followRange, normalise, tiltTargets, stepSprings, pentatonicFreq, pickClacks } from "./core.js";
import { openCamera, createDemoSource, createSampler } from "./camera.js";
import { createScene } from "./scene.js";
import { createAudio } from "./audio.js";
import { MATERIALS } from "./materials.js";

const SPRING = { stiffness: 170, damping: 8.5, coupling: 45 };
const MAX_TILT = 0.45; // radians
const CLACK_THRESHOLD = 1.6; // tile speed (rad/s) that makes a sound
const CLACK_COOLDOWN = 0.14; // seconds before the same tile can sound again
const NOTES = 15; // three octaves of pentatonic across the width
const PICKS_PER_FRAME = 4;

const audio = createAudio();
const pickIdx = new Int32Array(PICKS_PER_FRAME);
const pickSpeed = new Float32Array(PICKS_PER_FRAME);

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

let source = null;
let engine = null;
const light = { x: 0, y: 0, tx: 0, ty: 0 };
const home = { x: 0, y: 0 }; // where the light rests unless the user takes control
let followLight = false; // off until the user turns it on in the settings panel
let usingTilt = false;

function build() {
  engine?.dispose();
  const { cols, rows } = gridFor(window.innerWidth, window.innerHeight);
  const view = createScene(canvas, cols, rows, materialName);
  const n = cols * rows;
  engine = {
    cols,
    rows,
    view,
    sampler: createSampler(cols, rows),
    pos: new Float32Array(n * 2),
    vel: new Float32Array(n * 2),
    target: new Float32Array(n * 2),
    until: new Float32Array(n), // per-tile clack cooldown
    range: { lo: 0.1, hi: 0.9 },
    pct: [0, 1],
    dispose: () => view.dispose(),
  };
  // rest with the light up and to the left, like a window
  home.x = -view.halfW * 0.35;
  home.y = view.halfH * 0.4;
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

  percentiles(luma, 0.05, 0.95, engine.pct);
  followRange(engine.range, engine.pct[0], engine.pct[1], 0.05);
  const { lo, hi } = engine.range;
  const bright = luma; // normalise in place
  for (let i = 0; i < bright.length; i++) bright[i] = normalise(bright[i], lo, hi);

  const ease = 1 - Math.exp(-dt * 8);
  light.x += (light.tx - light.x) * ease;
  light.y += (light.ty - light.y) * ease;

  const v = engine.view;
  tiltTargets(bright, engine.cols, engine.rows, v.tile, light, MAX_TILT, engine.target);
  stepSprings(engine.pos, engine.vel, engine.target, engine.cols, engine.rows, dt, SPRING);
  v.render(engine.pos, light.x, light.y);

  const count = pickClacks(engine.vel, engine.cols * engine.rows, engine.until, now / 1000, CLACK_THRESHOLD, pickIdx, pickSpeed);
  for (let k = 0; k < count; k++) {
    const i = pickIdx[k];
    const col = i % engine.cols;
    engine.until[i] = now / 1000 + CLACK_COOLDOWN;
    const step = Math.floor((col / engine.cols) * NOTES);
    const level = Math.min(1, (pickSpeed[k] - CLACK_THRESHOLD) / 4 + 0.25);
    audio.clack(pentatonicFreq(step), (col / (engine.cols - 1)) * 1.6 - 0.8, level);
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

if (new URLSearchParams(location.search).has("debug")) window.__clatter = { audio, light, home };
