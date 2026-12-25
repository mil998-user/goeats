import assert from "node:assert/strict";
import { test } from "node:test";
import { fitCart } from "../src/utils/fitCart.ts";
import { onePerBrand, pickPlace } from "../src/utils/nearby.ts";

const NOON = new Date("2026-12-25T17:00:00Z").getTime(); // 12:00 in Ecuador
const week = (closed) => JSON.stringify({ v: 1, days: Array.from({ length: 7 }, () => ({ closed, open: "09:00", close: "22:00" })) });
const HERE = { lat: -0.18, lng: -78.48, address: "Mi casa" };
const at = (id, lat, more = {}) => ({ id, slug: `l${id}`, name: `Casa ${id}`, mapLatitude: lat, mapLongitude: -78.48, openingHours: week(false), brandId: 1, brandName: id === 1 ? null : "Casa 1", ...more });
const [central, north, valley] = [at(1, -0.21), at(2, -0.19), at(3, -0.5)];
const pick = (list, more = {}) => pickPlace(list, "place" in more ? more.place : HERE, 10, NOON, more.keep)?.id ?? null;

test("atiende el local abierto más cercano que llega", () => {
  assert.equal(pick([central, north, valley]), 2);
  assert.equal(pick([central, { ...north, openingHours: week(true) }, valley]), 1, "el más cercano está cerrado");
  assert.equal(pick([{ ...central, openingHours: week(true) }, { ...north, openingHours: week(true) }]), 2, "todos cerrados: el más cercano");
  assert.equal(pick([valley]), null, "ninguno llega");
  assert.equal(pick([central, { ...north, openingHours: null }]), 2, "sin horario se toma como abierto");
});

test("se respeta el local que eligió el cliente mientras llegue", () => {
  assert.equal(pick([central, north, valley], { keep: "l1" }), 1);
  assert.equal(pick([central, north, valley], { keep: "l3" }), 2);
});

test("una marca sale en una sola tarjeta, y el independiente aparte", () => {
  const own = at(4, -0.185, { brandId: 4, brandName: null, name: "Solo" });
  const cards = onePerBrand([valley, own, north, central], HERE, 10, NOON);
  assert.deepEqual(cards.map((c) => [c.id, c.name, c.places, c.servedBy]), [[2, "Casa 1", 3, "Casa 2"], [4, "Solo", 1, "Solo"]]);
  assert.ok(Math.abs(cards[0].km - 1.11) < 0.05);
  const anywhere = onePerBrand([valley, own, north, central], null, 10, NOON);
  assert.deepEqual(anywhere.map((c) => [c.id, c.places, c.km]), [[1, 3, null], [4, 1, null]], "sin ubicación representa la central");
  assert.deepEqual(onePerBrand([valley], HERE, 10, NOON), []);
});

const line = (variantId, baseId, price, itemName) => ({ uid: `u${variantId}`, variantId, baseId, price, quantity: 2, itemName, name: "Normal", comments: "sin sal" });
test("al cambiar de local el carrito se conserva y dice qué cambió", () => {
  const menu = [{ id: 21, baseId: 11, price: 5 }, { id: 22, baseId: 12, price: 9 }];
  const fit = fitCart([line(11, 11, 5, "Seco"), line(12, 12, 8, "Churrasco"), line(13, 13, 4, "Encebollado")], menu);
  assert.deepEqual(fit.lines.map((l) => [l.variantId, l.price, l.quantity, l.comments]), [[21, 5, 2, "sin sal"], [22, 9, 2, "sin sal"]]);
  assert.deepEqual([fit.removed, fit.repriced], [["Encebollado"], ["Churrasco"]]);
});
test("las opciones elegidas siguen con el precio del nuevo local", () => {
  const options = JSON.stringify({ groups: [{ name: "Bebida", required: true, max: 1, choices: [{ name: "Cola", price: 1.5 }] }] });
  const fit = fitCart([{ ...line(11, 11, 6, "Combo"), choices: [{ group: "Bebida", name: "Cola", price: 1 }] }], [{ id: 21, baseId: 11, price: 5, options }]);
  assert.deepEqual([fit.lines[0].price, fit.lines[0].choices[0].price], [6.5, 1.5]);
});
test("un carrito guardado antes, sin plato de origen, se reconoce en su local", () => {
  const fit = fitCart([{ ...line(21, undefined, 5, "Seco") }], [{ id: 21, baseId: 11, price: 5 }]);
  assert.deepEqual([fit.lines[0].variantId, fit.lines[0].baseId, fit.removed.length], [21, 11, 0]);
});
