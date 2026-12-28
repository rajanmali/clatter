import test from "node:test";
import assert from "node:assert/strict";
import { VERSION } from "../src/core.js";

test("core module loads", () => {
  assert.equal(typeof VERSION, "string");
});
