import { percentiles, followRange, normalise, tiltTargets, stepSprings } from "./core.js";
import { openCamera, createDemoSource, createSampler } from "./camera.js";
import { createScene, gridFor } from "./scene.js";

const SPRING = { stiffness: 170, damping: 8.5, coupling: 45 };
const MAX_TILT = 0.45; // radians

const $ = (id) => document.getElementById(id);
const canvas = $("stage");
const overlay = $("overlay");
const message = $("message");
const hint = $("hint");
const sourceBtn = $("source");

let source = null;
let engine = null;
const light = { x: 0, y: 0, tx: 0, ty: 0 };
let usingTilt = false;

function build() {
  engine?.dispose();
  const { cols, rows } = gridFor(window.innerWidth, window.innerHeight);
  const view = createScene(canvas, cols, rows);
  const n = cols * rows;
  engine = {
    cols,
    rows,
    view,
    sampler: createSampler(cols, rows),
    pos: new Float32Array(n * 2),
    vel: new Float32Array(n * 2),
    target: new Float32Array(n * 2),
    range: { lo: 0.1, hi: 0.9 },
    pct: [0, 1],
    dispose: () => view.dispose(),
  };
  // start with the light up and to the left, like a window
  light.tx = light.x = -view.halfW * 0.35;
  light.ty = light.y = view.halfH * 0.4;
}

function setLightFromPointer(clientX, clientY) {
  if (!engine) return;
  const v = engine.view;
  light.tx = (clientX / window.innerWidth - 0.5) * 2 * v.halfW;
  light.ty = -(clientY / window.innerHeight - 0.5) * 2 * v.halfH;
}

function onOrientation(ev) {
  if (!engine || ev.gamma == null || ev.beta == null) return;
  usingTilt = true;
  const v = engine.view;
  const clamp = (x) => Math.max(-1, Math.min(1, x));
  light.tx = clamp(ev.gamma / 30) * v.halfW;
  light.ty = clamp(-(ev.beta - 50) / 30) * v.halfH;
}

async function enableTilt() {
  const D = window.DeviceOrientationEvent;
  if (!D) return;
  try {
    if (typeof D.requestPermission === "function") {
      if ((await D.requestPermission()) !== "granted") return;
    }
    window.addEventListener("deviceorientation", onOrientation);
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
}

async function start(useDemo) {
  message.textContent = "";
  try {
    source?.stop();
    source = useDemo ? createDemoSource() : await openCamera();
  } catch (err) {
    message.textContent =
      err?.name === "NotAllowedError"
        ? "Camera permission was denied. You can allow it in your browser settings, or try the demo."
        : `Could not open the camera. ${err?.message ?? ""}`.trim();
    $("demo").hidden = false;
    return;
  }
  overlay.hidden = true;
  sourceBtn.hidden = false;
  sourceBtn.textContent = source.kind === "demo" ? "Use camera" : "Demo";
  hint.hidden = false;
  hint.textContent = "Move to ripple the tiles. " + (usingTilt ? "Tilt your phone to move the light." : "Move your pointer to move the light.");
  setTimeout(() => (hint.hidden = true), 6000);
}

$("begin").addEventListener("click", async () => {
  enableTilt(); // must be called from a user gesture on iOS
  await start(false);
});
$("demo").addEventListener("click", () => {
  enableTilt();
  start(true);
});
sourceBtn.addEventListener("click", () => start(source?.kind !== "demo"));

window.addEventListener("pointermove", (e) => {
  if (!usingTilt) setLightFromPointer(e.clientX, e.clientY);
});
window.addEventListener("pointerdown", (e) => setLightFromPointer(e.clientX, e.clientY));

let resizeTimer;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(build, 200);
});

build();
requestAnimationFrame(frame);

// ?demo skips the prompt, handy for testing without a camera
if (new URLSearchParams(location.search).has("demo")) start(true);
