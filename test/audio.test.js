import test from "node:test";
import assert from "node:assert/strict";
import { VOICES } from "../src/voices.js";

const MODES = VOICES.wood.modes;
const THUD = VOICES.wood.thud;

test("wood modes follow the free-free bar ratios and die away faster going up", () => {
  assert.deepEqual(
    MODES.map((m) => m.ratio),
    [1, 2.76, 5.4],
  );
  for (let i = 1; i < MODES.length; i++) assert.ok(MODES[i].tau < MODES[i - 1].tau);
});

test("the thud is low, drops in pitch, and stays quieter than the strike", () => {
  assert.ok(THUD.to < THUD.from && THUD.from < 150);
  assert.ok(THUD.gain > 0 && THUD.gain < 0.5);
});
