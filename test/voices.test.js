import test from "node:test";
import assert from "node:assert/strict";
import { VOICES, VOICE_NAMES } from "../src/voices.js";
import { MATERIAL_NAMES } from "../src/materials.js";

test("every material has a voice, and no voice is missing a part", () => {
  assert.deepEqual([...VOICE_NAMES].sort(), [...MATERIAL_NAMES].sort());
  for (const [name, v] of Object.entries(VOICES)) {
    assert.ok(v, name);
    for (const key of ["modes", "tick", "thud", "baseHz", "double", "verb", "servo"]) assert.ok(key in v, `${name}.${key}`);
    assert.ok(v.double >= 0 && v.double <= 1 && v.verb >= 0 && v.verb <= 1);
  }
});

test("modes ascend in ratio, start at 1, and die faster going up", () => {
  for (const [name, v] of Object.entries(VOICES)) {
    assert.equal(v.modes[0].ratio, 1, name);
    for (let i = 1; i < v.modes.length; i++) {
      assert.ok(v.modes[i].ratio > v.modes[i - 1].ratio, `${name} ratio ${i}`);
      assert.ok(v.modes[i].tau < v.modes[i - 1].tau, `${name} tau ${i}`);
      assert.ok(v.modes[i].gain <= v.modes[i - 1].gain, `${name} gain ${i}`);
    }
  }
});

test("wood keeps the free-free bar ratios", () => {
  assert.deepEqual(VOICES.wood.modes.map((m) => m.ratio), [1, 2.76, 5.4]);
});

test("materials differ the way their physics says: gold low and heavy, gunmetal high and bright", () => {
  const { wood, gold, gunmetal } = VOICES;
  assert.ok(gold.baseHz < wood.baseHz && wood.baseHz < gunmetal.baseHz, "pitch order");
  assert.ok(gold.thud.gain > gunmetal.thud.gain, "gold is heavier than gunmetal");
  assert.ok(gunmetal.tick.maxHz > wood.tick.maxHz && wood.tick.maxHz > gold.tick.maxHz, "tick brightness order");
  assert.ok(gunmetal.modes[0].tau > gold.modes[0].tau, "steel rings longer than soft gold");
  assert.ok(gunmetal.servo.loHz > wood.servo.loHz && wood.servo.loHz > gold.servo.loHz, "servo patter brightness order");
});

test("the thud is low, drops in pitch, and stays quieter than the strike in every material", () => {
  for (const [name, v] of Object.entries(VOICES)) {
    assert.ok(v.thud.to < v.thud.from && v.thud.from < 220, name);
    assert.ok(v.thud.gain > 0 && v.thud.gain < 0.5, name);
  }
});

test("servo ticks are a quiet band-limited texture", () => {
  for (const [name, v] of Object.entries(VOICES)) {
    assert.ok(v.servo.loHz < v.servo.hiHz && v.servo.hiHz < 9000, name);
    assert.ok(v.servo.gain > 0 && v.servo.gain < 0.5, name);
    assert.ok(v.servo.whirr >= 0 && v.servo.whirr <= 1, name);
  }
});
