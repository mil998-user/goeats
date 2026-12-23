import { test } from "node:test";
import assert from "node:assert/strict";
import { RESET_MINUTES, createResetToken, getResetUserId, getWebBase, isResetTokenFor } from "../../src/modules/auth/passwordReset";

const SECRET = "secreto-de-prueba";
const NOW = Date.UTC(2026, 11, 23, 12);
const user = { id: 7, email: "ana@example.test", password: "hash-1" };
const token = createResetToken(user, SECRET, NOW);

test("el enlace sirve para su cuenta mientras no venza", () => {
  assert.equal(getResetUserId(token), 7);
  assert.equal(isResetTokenFor(token, user, SECRET, NOW + (RESET_MINUTES - 1) * 60000), true);
  assert.equal(isResetTokenFor(token, user, SECRET, NOW + (RESET_MINUTES + 1) * 60000), false);
});

test("el enlace muere si cambia la contraseña o el correo, y no sirve para otra cuenta", () => {
  assert.equal(isResetTokenFor(token, { ...user, password: "hash-2" }, SECRET, NOW), false);
  assert.equal(isResetTokenFor(token, { ...user, email: "otra@example.test" }, SECRET, NOW), false);
  assert.equal(isResetTokenFor(token, { ...user, id: 8 }, SECRET, NOW), false);
});

test("no se puede alargar ni inventar un enlace", () => {
  const [id, expires, signature] = token.split(".");
  assert.equal(isResetTokenFor(`${id}.${Number(expires) + 9999}.${signature}`, user, SECRET, NOW), false);
  assert.equal(isResetTokenFor(token, user, "otro-secreto", NOW), false);
  for (const bad of [undefined, null, 5, {}, "", "7", "7.1", "a.b.c", "7..", token + ".x"]) {
    assert.equal(getResetUserId(bad) !== null && isResetTokenFor(bad, user, SECRET, NOW), false);
  }
});

test("la dirección del enlace sale de la configuración, nunca de una página ajena", () => {
  const local = "http://127.0.0.1:5179";
  assert.equal(getWebBase({ APP_URL: "https://goeats.example/" }, local), "https://goeats.example");
  assert.equal(getWebBase({ CORS_ORIGINS: " https://web.example/ , https://otra.example" }, local), "https://web.example");
  assert.equal(getWebBase({ NODE_ENV: "production" }, local), null);
  assert.equal(getWebBase({ NODE_ENV: "development" }, local), local);
  assert.equal(getWebBase({ NODE_ENV: "development" }, "http://192.168.1.20:5173"), "http://192.168.1.20:5173");
  for (const evil of ["https://malo.example", "http://localhost.malo.example", "http://127.0.0.1:80@malo.example", undefined]) {
    assert.equal(getWebBase({ NODE_ENV: "development" }, evil), "http://localhost:5173");
  }
});
