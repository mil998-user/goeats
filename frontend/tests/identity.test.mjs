import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const countries = (file) => readFileSync(new URL(file, import.meta.url), "utf8").match(/export const COUNTRIES = \(([\s\S]*?)\)\.split/)[1].replace(/\s/g, "");
test("la web y el servidor aceptan los mismos países de pasaporte", () => {
  assert.equal(countries("../src/utils/identity.ts"), countries("../../backend/src/utils/identity.ts"));
  assert.ok(!/\bEC\b/.test(countries("../src/utils/identity.ts")));
});
