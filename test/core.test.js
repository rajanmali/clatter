import test from "node:test";
import assert from "node:assert/strict";
import {
  lumaGrid,
  percentiles,
  followRange,
  normalise,
  tiltTargets,
  stepSprings,
} from "../src/core.js";

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);

test("lumaGrid weights green most and ignores alpha", () => {
  const out = new Float32Array(3);
  lumaGrid(new Uint8ClampedArray([255, 0, 0, 9, 0, 255, 0, 9, 0, 0, 255, 9]), out);
  near(out[0], 0.2126);
  near(out[1], 0.7152);
  near(out[2], 0.0722);
});

test("percentiles finds the ends of a ramp", () => {
  const v = new Float32Array(1000).map((_, i) => i / 999);
  const [lo, hi] = percentiles(v, 0.05, 0.95);
  assert.ok(lo > 0.03 && lo < 0.1, `lo ${lo}`);
  assert.ok(hi > 0.9 && hi <= 1, `hi ${hi}`);
});

test("percentiles handles a flat frame and out of range values", () => {
  const [lo, hi] = percentiles(new Float32Array(50).fill(0.4));
  assert.ok(lo <= 0.4 && hi >= 0.4);
  const [a, b] = percentiles(new Float32Array([-1, 2, 2, 2]));
  assert.ok(a >= 0 && b <= 1);
});

test("followRange moves toward the target and keeps a minimum span", () => {
  const r = { lo: 0, hi: 1 };
  followRange(r, 0.4, 0.6, 1, 0.15);
  near(r.hi - r.lo, 0.2);
  followRange(r, 0.5, 0.5, 1, 0.15);
  near(r.hi - r.lo, 0.15);
  near((r.hi + r.lo) / 2, 0.5);
});

test("normalise clamps to 0..1", () => {
  assert.equal(normalise(-1, 0.2, 0.8), 0);
  assert.equal(normalise(2, 0.2, 0.8), 1);
  near(normalise(0.5, 0.2, 0.8), 0.5);
});

test("tiltTargets: bright tiles lean toward the light, dark tiles away", () => {
  // 3x1 row, tile 1, light far to the right at the same height
  const light = { x: 100, y: 0 };
  const bright = new Float32Array([1, 0.5, 0]);
  const t = tiltTargets(bright, 3, 1, 1, light, 0.5, new Float32Array(6));
  assert.ok(t[0] > 0.45, "bright leans right (toward light)");
  near(t[2], 0);
  assert.ok(t[4] < -0.45, "dark leans left (away)");
  near(t[1], 0, 1e-3); // no vertical lean: light is level with the row
});

test("tiltTargets is finite directly under the light", () => {
  const t = tiltTargets(new Float32Array([1]), 1, 1, 1, { x: 0, y: 0 }, 0.5, new Float32Array(2));
  assert.ok(Number.isFinite(t[0]) && Number.isFinite(t[1]));
});

const P = { stiffness: 180, damping: 9, coupling: 0 };

test("stepSprings settles on the target", () => {
  const pos = new Float32Array(2);
  const vel = new Float32Array(2);
  const target = new Float32Array([0.4, -0.2]);
  for (let i = 0; i < 600; i++) stepSprings(pos, vel, target, 1, 1, 1 / 60, P);
  near(pos[0], 0.4, 1e-3);
  near(pos[1], -0.2, 1e-3);
  near(vel[0], 0, 1e-3);
});

test("stepSprings overshoots (underdamped), which is the inertia we want", () => {
  const pos = new Float32Array(2);
  const vel = new Float32Array(2);
  const target = new Float32Array([0.4, 0]);
  let peak = 0;
  for (let i = 0; i < 120; i++) {
    stepSprings(pos, vel, target, 1, 1, 1 / 60, P);
    peak = Math.max(peak, pos[0]);
  }
  assert.ok(peak > 0.4 * 1.05, `peak ${peak}`);
});

test("stepSprings clamps a huge dt so it stays stable", () => {
  const pos = new Float32Array(2);
  const vel = new Float32Array(2);
  const target = new Float32Array([0.5, 0.5]);
  for (let i = 0; i < 50; i++) stepSprings(pos, vel, target, 1, 1, 5, P);
  assert.ok(Number.isFinite(pos[0]) && Math.abs(pos[0]) < 5);
});

test("coupling spreads motion to neighbours", () => {
  const cols = 5;
  const pos = new Float32Array(cols * 2);
  const vel = new Float32Array(cols * 2);
  const target = new Float32Array(cols * 2);
  pos[2 * 2] = 0.5; // middle tile displaced, targets all zero
  const p = { stiffness: 0, damping: 0, coupling: 60 };
  for (let i = 0; i < 10; i++) stepSprings(pos, vel, target, cols, 1, 1 / 60, p);
  assert.ok(pos[2 * 1] > 0, "left neighbour moved");
  assert.ok(pos[2 * 3] > 0, "right neighbour moved");
});

import { pentatonicFreq, pickMoving, motionEnergy } from "../src/core.js";

test("pentatonicFreq doubles each octave and uses 5 notes per octave", () => {
  near(pentatonicFreq(0, 100), 100);
  near(pentatonicFreq(5, 100), 200);
  near(pentatonicFreq(10, 100), 400);
  near(pentatonicFreq(2, 100) / 100, 2 ** (4 / 12));
  assert.ok(pentatonicFreq(-1, 100) < 100, "negative steps go below the base");
});

test("pickMoving only returns eligible tiles", () => {
  // speeds: 0.1 (slow), 3, 3 (cooling), 3
  const vel = new Float32Array([0.1, 0, 3, 0, 3, 0, 0, 3]);
  const until = new Float32Array([0, 0, 10, 0]);
  const seen = new Set();
  for (let k = 0; k < 300; k++) seen.add(pickMoving(vel, 4, until, 1, 1));
  assert.deepEqual([...seen].sort(), [1, 3]);
});

test("pickMoving is roughly uniform among moving tiles", () => {
  const n = 4;
  const vel = new Float32Array(n * 2).fill(0).map((_, i) => (i % 2 === 0 ? 3 : 0));
  const counts = new Array(n).fill(0);
  for (let k = 0; k < 4000; k++) counts[pickMoving(vel, n, new Float32Array(n), 0, 1)]++;
  for (const c of counts) assert.ok(c > 800 && c < 1200, `count ${c}`);
});

test("pickMoving returns -1 when nothing moves", () => {
  assert.equal(pickMoving(new Float32Array(8), 4, new Float32Array(4), 0, 1), -1);
});

test("motionEnergy is the mean speed", () => {
  near(motionEnergy(new Float32Array([3, 4, 0, 0]), 2), 2.5);
  assert.equal(motionEnergy(new Float32Array(0), 0), 0);
});

import { gridFor } from "../src/core.js";

test("gridFor gives larger tiles and always covers the viewport", () => {
  for (const [w, h] of [[1440, 900], [390, 844], [768, 1024], [3840, 2160], [200, 200]]) {
    const { cols, rows } = gridFor(w, h);
    assert.ok(cols >= 16 && cols <= 48, `cols ${cols}`);
    assert.ok(rows / cols >= h / w - 1e-9, "grid is at least as tall as the view");
  }
  assert.equal(gridFor(1440, 900).cols, 48);
  assert.equal(gridFor(390, 844).cols, 16);
});
