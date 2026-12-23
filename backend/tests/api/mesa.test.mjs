// The QR of the table: the owner decides if customers order from the phone or only see the menu (23 Dec 2026).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { api, catalogVariant, configError, ownerSession, SLUG } from "./helpers.mjs";

const opts = { skip: configError };
const catalogPath = `/api/restaurants/public/catalog/${SLUG}`;
let owner;
let restaurantId;
let areaId;
let tableId;
let itemId;
let variantId;
const orders = new Set();

const mine = (method, path, body) => api(method, `/api${path}`, { token: owner.token, body });
const setOrdering = (qrOrderingEnabled) => mine("PUT", `/restaurants/${restaurantId}`, { qrOrderingEnabled });
let turn = 0;
const orderAtTable = async (quantity = 1) => {
  const res = await api("POST", `${catalogPath}/order`, { body: { type: "DINE_IN", tableId, customerName: `Mesa ${++turn}`, items: [{ variantId, quantity }] } });
  if (res.json?.order?.id) orders.add(res.json.order.id);
  return res;
};

before(async () => {
  if (configError) return;
  owner = await ownerSession();
  restaurantId = (await catalogVariant()).restaurant.id;
  areaId = (await mine("POST", "/tables/dining-areas", { name: "Salón de prueba" })).json.diningArea.id;
  tableId = (await mine("POST", "/tables", { number: "Q1", capacity: 4, diningAreaId: areaId })).json.table.id;
  const { categories } = (await mine("GET", "/menu/categories")).json;
  itemId = (await mine("POST", "/menu/items", { name: "Plato QR de prueba", categoryId: categories[0].id })).json.menuItem.id;
  variantId = (await mine("POST", "/menu/variants", { name: "Unidad", price: 4.5, menuItemId: itemId })).json.variant.id;
});

after(async () => {
  if (configError) return;
  await setOrdering(true);
  for (const id of orders) await mine("PUT", `/orders/${id}/status`, { status: "CANCELLED", cancelReason: "Prueba automática" });
  if (areaId) assert.equal((await mine("DELETE", `/tables/dining-areas/${areaId}`)).status, 200);
  if (itemId) await mine("PUT", `/menu/items/${itemId}`, { isActive: false });
});

test("en modo solo menú la mesa no puede pedir, pero sí llamar y pedir la cuenta", opts, async () => {
  assert.equal((await setOrdering(false)).status, 200);
  assert.equal((await api("GET", `${catalogPath}?tableId=${tableId}`)).json.restaurant.qrOrderingEnabled, false);

  const refused = await orderAtTable();
  assert.equal(refused.status, 409);
  assert.equal(refused.json.code, "QR_ORDERING_OFF");
  assert.match(refused.json.message, /mesero/);

  for (const action of ["CALL", "BILL"]) {
    assert.equal((await api("POST", `${catalogPath}/call-waiter`, { body: { tableId, action } })).status, 200, action);
  }

  assert.equal((await setOrdering(true)).status, 200);
  assert.equal((await orderAtTable()).status, 201);
});

test("el interruptor solo acepta sí o no, y la pantalla de mesas lo conoce", opts, async () => {
  assert.equal((await setOrdering("no")).status, 400);
  assert.equal((await mine("GET", "/tables/dining-areas")).json.restaurant.qrOrderingEnabled, true);
});

test("la mesa ve su cuenta: precio de cada plato y total con lo que se fue sumando", opts, async () => {
  const first = await orderAtTable(2);
  const res = await orderAtTable(1);
  assert.equal(res.json.order.id, first.json.order.id);
  const { order } = (await api("GET", `${catalogPath}/order-status/${res.json.order.id}?token=${encodeURIComponent(res.json.statusToken)}`)).json;
  assert.ok(order.items.every((item) => item.price === 4.5));
  assert.equal(order.total, order.items.reduce((sum, item) => sum + item.price * item.quantity, 0));
});

test("un salón lleno con el mismo Wi-Fi puede seguir sus pedidos", opts, async () => {
  const { json } = await orderAtTable(3);
  const path = `${catalogPath}/order-status/${json.order.id}?token=${encodeURIComponent(json.statusToken)}`;
  // Other tables use the same connection: their checks must not block this one
  await Promise.all(Array.from({ length: 130 }, (_, i) => api("GET", `${catalogPath}/order-status/${900000 + i}?token=x`)));
  assert.equal((await api("GET", path)).status, 200);
});
