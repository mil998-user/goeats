// The QR of the table: the owner decides if customers order from the phone or only see the menu (23 Dec 2026).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { api, API_URL, catalogVariant, configError, login, ownerSession, SLUG } from "./helpers.mjs";

const opts = { skip: configError };
const catalogPath = `/api/restaurants/public/catalog/${SLUG}`;
let owner;
let restaurantId;
let areaId;
let tableId;
let tableKey;
let itemId;
let variantId;
const orders = new Set();

const mine = (method, path, body) => api(method, `/api${path}`, { token: owner.token, body });
const setOrdering = (qrOrderingEnabled) => mine("PUT", `/restaurants/${restaurantId}`, { qrOrderingEnabled });
let turn = 0;
const readKeys = async () => (await mine("GET", "/tables/qr-keys")).json.keys;
const orderAtTable = async (quantity = 1, key = tableKey) => {
  const res = await api("POST", `${catalogPath}/order`, { body: { type: "DINE_IN", tableId, tableKey: key, customerName: `Mesa ${++turn}`, items: [{ variantId, quantity }] } });
  if (res.json?.order?.id) orders.add(res.json.order.id);
  return res;
};

before(async () => {
  if (configError) return;
  owner = await ownerSession();
  restaurantId = (await catalogVariant()).restaurant.id;
  areaId = (await mine("POST", "/tables/dining-areas", { name: "Salón de prueba" })).json.diningArea.id;
  tableId = (await mine("POST", "/tables", { number: "Q1", capacity: 4, diningAreaId: areaId })).json.table.id;
  tableKey = (await readKeys())[tableId];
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
    assert.equal((await api("POST", `${catalogPath}/call-waiter`, { body: { tableId, tableKey, action } })).status, 200, action);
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

test("sin la clave del QR no se pide, no se llama al mesero y no se ve el Wi-Fi", opts, async () => {
  assert.match(tableKey, /^[\w-]{16}$/);
  for (const key of [null, "", "x".repeat(16), tableKey.toLowerCase() + "x", [tableKey]]) {
    const res = await orderAtTable(1, key);
    assert.equal(res.status, 403, String(key));
    assert.equal(res.json.code, "TABLE_KEY");
    assert.equal((await api("POST", `${catalogPath}/call-waiter`, { body: { tableId, tableKey: key, action: "BILL" } })).status, 403);
  }
  // The key of another table does not work either
  const other = Object.entries(await readKeys()).find(([id]) => Number(id) !== tableId)[1];
  assert.equal((await orderAtTable(1, other)).status, 403);

  const wrong = (await api("GET", `${catalogPath}?tableId=${tableId}`)).json;
  assert.equal(wrong.atTable, false);
  assert.equal(wrong.restaurant.wifiPassword, null);
  assert.equal((await api("GET", `${catalogPath}?tableId=${tableId}&k=${tableKey}`)).json.atTable, true);
});

test("la clave no sale en la carta ni en el pedido, y solo la ve el personal de su local", opts, async () => {
  assert.ok(!(await api("GET", `${catalogPath}?tableId=${tableId}&k=${tableKey}`)).text.includes(tableKey));
  assert.ok(!(await orderAtTable(4)).text.includes(tableKey));
  assert.equal((await api("GET", "/api/tables/qr-keys")).status, 401);
  if (!process.env.TEST_OTHER_OWNER_USER) return;
  const other = await login(process.env.TEST_OTHER_OWNER_USER, process.env.TEST_OTHER_OWNER_PASSWORD);
  assert.equal((await api("GET", "/api/tables/qr-keys", { token: other.token })).json.keys[tableId], undefined);
  assert.equal((await api("POST", `/api/tables/${tableId}/qr-key`, { token: other.token })).status, 404);
});

test("al cambiar la clave, el código anterior deja de servir", opts, async () => {
  const old = tableKey;
  assert.equal((await readKeys())[tableId], old); // asking again keeps the printed codes working
  tableKey = (await mine("POST", `/tables/${tableId}/qr-key`)).json.key;
  assert.notEqual(tableKey, old);
  assert.equal((await orderAtTable(5, old)).status, 403);
  assert.ok((await orderAtTable(5)).status < 300);
});

test("el celular de la mesa se entera solo de los cambios de su pedido", opts, async () => {
  const { io } = createRequire(new URL("../../../frontend/package.json", import.meta.url))("socket.io-client");
  const { order, statusToken } = (await orderAtTable()).json;
  const phone = io(API_URL, { transports: ["websocket"], forceNew: true, reconnection: false });
  try {
    const events = [];
    phone.onAny((name, data) => events.push([name, data]));
    const watch = (data) => phone.timeout(2000).emitWithAck("watch-table-order", { slug: SLUG, orderId: order.id, ...data });
    assert.equal(await watch({ token: "x".repeat(statusToken.length) }), false);
    assert.equal(await watch({ token: statusToken }), true);
    const { items } = (await mine("GET", `/orders/${order.id}`)).json.order;
    assert.equal((await mine("PUT", `/kitchen/items/${items[0].id}/status`, { status: "READY" })).status, 200);
    for (let i = 0; i < 40 && events.length === 0; i++) await new Promise((resolve) => setTimeout(resolve, 50));
    // Only that something changed: neither dishes nor names of the other tables
    assert.ok(events.length > 0);
    assert.deepEqual(events[0], ["live", { topics: ["orders"] }]);
  } finally {
    phone.disconnect();
  }
});
