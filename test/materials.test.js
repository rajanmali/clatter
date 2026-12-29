import test from "node:test";
import assert from "node:assert/strict";
import { MATERIALS, MATERIAL_NAMES, shade } from "../src/materials.js";

test("there are three materials: wood, gold and gunmetal", () => {
  assert.deepEqual(MATERIAL_NAMES, ["wood", "gold", "gunmetal"]);
  for (const m of Object.values(MATERIALS)) {
    assert.ok(m.label && m.texture);
    assert.ok(m.metalness >= 0 && m.metalness <= 1);
    assert.ok(m.roughness > 0 && m.roughness <= 1);
    assert.ok(m.tilt > 0.2 && m.tilt < 0.9, `${m.label} tilt`);
    assert.match(m.bezel, /^#[0-9a-f]{6}$/i);
  }
});

test("shade is the tint at the middle and varies with the random numbers", () => {
  for (const m of Object.values(MATERIALS)) {
    const mid = shade(m, 0.5, 0.5, 0.5);
    assert.ok(Math.abs(mid.l - m.tint.l) < 1e-9);
    const a = shade(m, 0, 0, 0);
    const b = shade(m, 1, 1, 1);
    assert.ok(b.l > a.l, `${m.label} lightness varies`);
    assert.ok(b.s > a.s || m.tint.s + m.spread.s > 1, `${m.label} saturation varies`);
  }
});

test("shade stays inside valid HSL ranges for any random input", () => {
  for (const m of Object.values(MATERIALS)) {
    for (let i = 0; i < 200; i++) {
      const c = shade(m, Math.random(), Math.random(), Math.random());
      assert.ok(c.h >= 0 && c.h < 1 && c.s >= 0 && c.s <= 1 && c.l >= 0 && c.l <= 1);
    }
  }
});

test("shade is deterministic, so a tile keeps its own shade", () => {
  const x = shade(MATERIALS.gold, 0.2, 0.7, 0.4);
  const y = shade(MATERIALS.gold, 0.2, 0.7, 0.4);
  assert.deepEqual(x, y);
});
