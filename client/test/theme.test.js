import assert from "node:assert/strict";
import { test } from "node:test";
import { themeToSave } from "../src/services/theme.js";

test("a choice that differs from the device is saved", () => {
  assert.equal(themeToSave("dark", "light"), "dark");
  assert.equal(themeToSave("light", "dark"), "light");
});

test("a choice that matches the device clears the saved one, so the page follows the device", () => {
  assert.equal(themeToSave("light", "light"), null);
  assert.equal(themeToSave("dark", "dark"), null);
});
