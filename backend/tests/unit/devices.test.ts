import assert from "node:assert/strict";
import { test } from "node:test";
import { deviceLabel, hashKey, isDeviceAlive, nextKey, readRefresh } from "../../src/modules/devices/deviceRules";

const NOW = new Date("2026-12-24T15:00:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const DAY = 24 * 60 * 60 * 1000;
const device = { id: 7, app: "goeats", refreshHash: hashKey("new"), previousHash: hashKey("old"), rotatedAt: ago(30 * 1000), keyUsed: true, lastSeenAt: ago(DAY), createdAt: ago(5 * DAY), revokedAt: null };

test("la llave vigente se cambia por otra", () => {
  assert.equal(readRefresh(device, "new", NOW), "rotate");
});
test("la llave anterior sirve 60 segundos y entrega la misma llave nueva", () => {
  assert.equal(readRefresh(device, "old", NOW), "repeat");
  assert.equal(nextKey("secret", 7, "old"), nextKey("secret", 7, "old"));
  assert.notEqual(nextKey("secret", 7, "old"), nextKey("secret", 8, "old"));
});
test("la llave anterior, pasados 60 segundos, cierra el aparato", () => {
  assert.equal(readRefresh({ ...device, rotatedAt: ago(61 * 1000) }, "old", NOW), "close");
});
test("si la respuesta se perdió y nadie usó la llave nueva, la anterior todavía sirve", () => {
  assert.equal(readRefresh({ ...device, rotatedAt: ago(3 * 60 * 60 * 1000), keyUsed: false }, "old", NOW), "repeat");
});
test("90 días sin uso, un aparato cerrado o una llave desconocida no renuevan", () => {
  assert.equal(readRefresh({ ...device, lastSeenAt: ago(91 * DAY) }, "new", NOW), "refuse");
  assert.equal(readRefresh({ ...device, revokedAt: NOW }, "new", NOW), "refuse");
  assert.equal(readRefresh(device, "other", NOW), "refuse");
  assert.equal(readRefresh({ ...device, refreshHash: null }, "new", NOW), "refuse");
});
test("la web vale 8 horas desde que se entró; la app, 90 días desde el último uso", () => {
  const web = { ...device, app: "web", createdAt: ago(7 * 60 * 60 * 1000), lastSeenAt: NOW };
  assert.equal(isDeviceAlive(web, NOW), true);
  assert.equal(isDeviceAlive({ ...web, createdAt: ago(9 * 60 * 60 * 1000) }, NOW), false);
  assert.equal(isDeviceAlive({ ...device, lastSeenAt: ago(89 * DAY) }, NOW), true);
  assert.equal(isDeviceAlive({ ...device, revokedAt: NOW }, NOW), false);
});
test("el nombre del aparato se entiende", () => {
  assert.equal(deviceLabel("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 Edg/140.0"), "Edge en Windows");
  assert.equal(deviceLabel("Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36"), "Chrome en Android");
  assert.equal(deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"), "Safari en iPhone");
  assert.equal(deviceLabel(undefined), "Navegador");
});
