import assert from "node:assert/strict";
import { test } from "node:test";
import { nearbyOnly, readPlace } from "../src/utils/nearby.ts";

const at = (id, mapLatitude, mapLongitude) => ({ id, mapLatitude, mapLongitude });
const QUITO = { lat: -0.1807, lng: -78.4842, address: "Av. Amazonas" };
const list = [at(1, -0.182, -78.476), at(2, -3.9965, -79.203), at(3, null, null)];
const ids = (rows) => rows.map((r) => r.id);

test("con ubicación solo salen los locales que llegan; sin ubicación salen todos", () => {
  assert.deepEqual(ids(nearbyOnly(list, QUITO, 10)), [1]);
  assert.deepEqual(ids(nearbyOnly(list, null, 10)), [1, 2, 3]);
});
test("el límite de kilómetros es el que manda el servidor", () => {
  assert.deepEqual(ids(nearbyOnly(list, QUITO, 0.5)), []);
  assert.deepEqual(ids(nearbyOnly(list, QUITO, 1000)), [1, 2]);
});
test("una ubicación guardada dañada no se usa", () => {
  assert.deepEqual(readPlace(JSON.stringify(QUITO)), QUITO);
  for (const bad of [null, "", "{", "null", "5", '{"lat":"a","lng":1}', '{"lat":95,"lng":1}', '{"lat":1}']) assert.equal(readPlace(bad), null);
  assert.equal(readPlace('{"lat":1,"lng":2}').address, "");
});
