import assert from "node:assert/strict";
import { test } from "node:test";
import { alongLine, placeLabels } from "../src/map/labels.ts";
import { readTile } from "../src/map/vectorTile.ts";
import { mapAppLink, readMapsLink } from "../src/utils/mapsLink.ts";

// A small tile written by hand: a street with its name and a square
const varint = (n) => (n < 128 ? [n] : [(n % 128) + 128, ...varint(Math.floor(n / 128))]);
const block = (field, bytes) => [...varint(field * 8 + 2), ...varint(bytes.length), ...bytes];
const number = (field, n) => [field * 8, ...varint(n)];
const text = (field, value) => block(field, [...new TextEncoder().encode(value)]);
const zig = (n) => varint(n < 0 ? -n * 2 - 1 : n * 2);
const command = (kind, times) => varint(times * 8 + kind);
const layer = (name, shapes, keys, values) => block(3, [...text(1, name), ...shapes.flatMap((s) => block(2, s)), ...keys.flatMap((k) => text(3, k)), ...values.flatMap((v) => block(4, v)), ...number(5, 4096), ...number(15, 2)]);
const street = [...block(2, [0, 0, 1, 1]), ...number(3, 2), ...block(4, [...command(1, 1), ...zig(100), ...zig(2000), ...command(2, 2), ...zig(1900), ...zig(0), ...zig(1900), ...zig(-50)])];
const square = [...number(3, 3), ...block(4, [...command(1, 1), ...zig(10), ...zig(10), ...command(2, 2), ...zig(20), ...zig(0), ...zig(0), ...zig(20), ...command(7, 1)])];
const tile = new Uint8Array([
  ...layer("transportation_name", [street], ["name", "class"], [text(1, "Calle Bolívar"), text(1, "primary")]),
  ...layer("building", [square], [], []),
  ...layer("mountain_peak", [square], [], []),
]);
const WANTED = new Set(["transportation_name", "building"]);

test("lee las calles y sus nombres del mapa abierto, y deja lo que no se dibuja", () => {
  const layers = readTile(tile, WANTED);
  assert.deepEqual(Object.keys(layers), ["transportation_name", "building"]);
  assert.deepEqual(layers.transportation_name.shapes[0], { type: 2, props: { name: "Calle Bolívar", class: "primary" }, parts: [[100, 2000, 2000, 2000, 3900, 1950]] });
  assert.deepEqual(layers.building.shapes[0].parts, [[10, 10, 30, 10, 30, 30]]);
  assert.throws(() => readTile(tile.subarray(0, 40), WANTED));
});

test("los nombres no se tocan entre sí ni salen del pedazo de mapa", () => {
  const { transportation_name } = readTile(tile, WANTED);
  const twice = { transportation_name: { ...transportation_name, shapes: [transportation_name.shapes[0], transportation_name.shapes[0]] } };
  const labels = placeLabels(twice, 512, 15, (t) => t.length * 7);
  assert.equal(labels.length, 1);
  assert.equal(labels[0].letters.map((l) => l.char).join(""), "Calle Bolívar");
  assert.ok(labels[0].box.every((edge) => edge > 0 && edge < 512));
  assert.equal(placeLabels(twice, 512, 11, (t) => t.length * 7).length, 0, "de lejos no se escriben las calles");
});

test("un nombre nunca queda de cabeza y no se dobla en una esquina cerrada", () => {
  const width = () => 8;
  const letters = alongLine([300, 50, 0, 50], "Sucre", 150, width);
  assert.equal(letters.map((l) => l.char).join(""), "ercuS");
  assert.ok(letters[0].x > letters[4].x, "se lee de izquierda a derecha");
  assert.ok(letters.every((l) => Math.abs(Math.sin(l.angle)) < 0.01 && Math.cos(l.angle) > 0.99));
  assert.equal(alongLine([0, 0, 30, 0, 30, 30], "Sucre", 30, width), null);
  assert.equal(alongLine([0, 0, 20, 0], "Sucre", 10, width), null, "no cabe");
});

test("cómo llegar abre la app de mapas del teléfono, sin depender de Google", () => {
  assert.equal(mapAppLink(-0.2, -78.5, null, "Android 15"), "geo:-0.2,-78.5?q=-0.2,-78.5");
  assert.equal(mapAppLink(null, null, "Calle Uno y Dos", "Android 15"), "geo:0,0?q=Calle%20Uno%20y%20Dos");
  assert.equal(mapAppLink(-0.2, -78.5, null, "iPhone"), "maps://?daddr=-0.2,-78.5");
  assert.equal(mapAppLink(-0.2, -78.5, null, "Windows"), "https://www.openstreetmap.org/?mlat=-0.2&mlon=-78.5#map=17/-0.2/-78.5");
  assert.equal(mapAppLink(null, null, "", "Windows"), null);
});

test("se puede pegar un enlace de OpenStreetMap o de Google Maps", () => {
  const point = { lat: -3.99313, lng: -79.20422 };
  for (const link of ["https://www.openstreetmap.org/?mlat=-3.99313&mlon=-79.20422#map=17/-3.9/-79.2", "https://www.openstreetmap.org/#map=17/-3.99313/-79.20422", "https://www.google.com/maps/@-3.99313,-79.20422,17z"]) assert.deepEqual(readMapsLink(link), point);
  assert.equal(readMapsLink("https://maps.app.goo.gl/abc"), null);
});
