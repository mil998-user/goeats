// The customer and the waiter choose the options of a dish: bean, drink, ingredients (22 Dec 2026).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { api, configError, newCustomer, ownerSession, SLUG } from "./helpers.mjs";

const opts = { skip: configError };
const GROUPS = [
  { name: "Tipo de fréjol", required: true, max: 1, choices: [{ name: "Negro", price: 0 }, { name: "Rojo", price: 0 }] },
  { name: "Extras", required: false, max: 2, choices: [{ name: "Tocino", price: 1.25 }, { name: "Queso", price: 0.5 }] },
];
const RED = { group: "Tipo de fréjol", name: "Rojo" };
const BACON = { group: "Extras", name: "Tocino", price: 0 }; // a price sent by the browser is ignored
let owner;
let itemId;
let variantId;
let names = 0;

const mine = (method, path, body) => api(method, `/api${path}`, { token: owner.token, body });
const order = (choices, quantity = 1) =>
  mine("POST", "/orders", { type: "TAKEOUT", customerName: `Opciones ${++names} ${Date.now()}`, items: [{ variantId, quantity, choices }] });

before(async () => {
  if (configError) return;
  owner = await ownerSession();
  const { categories } = (await mine("GET", "/menu/categories")).json;
  itemId = (await mine("POST", "/menu/items", { name: "Nachos de prueba", categoryId: categories[0].id })).json.menuItem.id;
  variantId = (await mine("POST", "/menu/variants", { name: "Normal", price: 5, menuItemId: itemId, options: { removable: [], allowNotes: true, groups: GROUPS } })).json.variant.id;
});
after(async () => {
  if (itemId) await mine("PUT", `/menu/items/${itemId}`, { isActive: false });
});

test("el precio del extra lo pone el servidor y lo elegido queda en el pedido", opts, async () => {
  const res = await order([RED, BACON], 2);
  assert.equal(res.status, 201, res.text.slice(0, 200));
  assert.equal(res.json.order.total, 12.5);
  assert.deepEqual(JSON.parse(res.json.order.items[0].choices).map((c) => [c.name, c.price]), [["Rojo", 0], ["Tocino", 1.25]]);
});

test("no se puede pedir sin elegir lo obligatorio", opts, async () => {
  const res = await order([]);
  assert.equal(res.status, 400);
  assert.match(res.json.message, /Tipo de fréjol/);
});

test("al cambiar la cantidad se mantiene el extra, aunque la carta haya cambiado", opts, async () => {
  const saved = (await order([RED, BACON])).json.order;
  assert.equal((await mine("PUT", `/menu/items/${itemId}`, { groups: [GROUPS[0]] })).status, 200);
  const res = await mine("PUT", `/orders/${saved.id}`, { customerName: saved.customerName, items: [{ variantId, quantity: 3, choices: [RED, BACON] }] });
  assert.equal(res.status, 200, res.text.slice(0, 200));
  assert.equal(res.json.order.total, 18.75);
  // A new order can no longer use the option that was removed
  assert.equal((await order([RED, BACON])).status, 400);
  assert.equal((await mine("PUT", `/menu/items/${itemId}`, { groups: GROUPS })).status, 200);
});

test("el cliente también elige y la carta muestra las opciones", opts, async () => {
  const customer = await newCustomer("opc");
  const catalog = (await api("GET", `/api/restaurants/public/catalog/${SLUG}`)).json;
  const variant = catalog.menuCategories.flatMap((c) => c.items).flatMap((i) => i.variants).find((v) => v.id === variantId);
  assert.equal(JSON.parse(variant.options).groups.length, 2);
  const send = (choices) =>
    api("POST", `/api/restaurants/public/catalog/${SLUG}/order`, { token: customer.token, body: { type: "TAKEOUT", customerName: "Cliente opciones", deliveryPhone: "0991112233", paymentMethod: "CASH", items: [{ variantId, quantity: 1, choices }] } });
  assert.equal((await send(undefined)).status, 400);
  const res = await send([RED, BACON]);
  assert.equal(res.status, 201, res.text.slice(0, 200));
  assert.equal(res.json.order.total, 6.25);
});

test("la carta no guarda opciones mal escritas", opts, async () => {
  const res = await mine("PUT", `/menu/items/${itemId}`, { groups: [{ ...GROUPS[0], choices: [] }] });
  assert.equal(res.status, 400);
});
