// The daily limit of a dish is respected, and the order list does not download the whole history (23 Dec 2026).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { adminSession, api, configError, newCustomer, newDriver, ownerSession, SLUG } from "./helpers.mjs";

const opts = { skip: configError };
let owner;
let itemId;
let categoryId;
let names = 0;

const mine = (method, path, body) => api(method, `/api${path}`, { token: owner.token, body });
const dish = async (stockLimit) => (await mine("POST", "/menu/variants", { name: `P${++names}`, price: 2, menuItemId: itemId, stockLimit })).json.variant.id;
const order = (variantId, quantity) =>
  mine("POST", "/orders", { type: "TAKEOUT", customerName: `Limite ${++names} ${Date.now()}`, items: [{ variantId, quantity }] });
const leftInCatalog = async (variantId) => {
  const catalog = (await api("GET", `/api/restaurants/public/catalog/${SLUG}`)).json;
  return catalog.menuCategories.flatMap((c) => c.items).flatMap((i) => i.variants).find((v) => v.id === variantId).leftToday;
};

before(async () => {
  if (configError) return;
  owner = await ownerSession();
  categoryId = (await mine("GET", "/menu/categories")).json.categories[0].id;
  itemId = (await mine("POST", "/menu/items", { name: "Plato con límite", categoryId })).json.menuItem.id;
});
after(async () => {
  if (itemId) await mine("PUT", `/menu/items/${itemId}`, { isActive: false });
});

test("no se vende más que el límite del día, y cancelar devuelve lo pedido", opts, async () => {
  const id = await dish(3);
  assert.equal(await leftInCatalog(id), 3);
  const first = await order(id, 2);
  assert.equal(first.status, 201, first.text.slice(0, 200));
  assert.equal(await leftInCatalog(id), 1);

  const tooMany = await order(id, 2);
  assert.equal(tooMany.status, 400);
  assert.match(tooMany.json.message, /solo queda 1/);

  // The same dish in two lines counts together
  const twoLines = await mine("POST", "/orders", {
    type: "TAKEOUT",
    customerName: `Limite dos ${Date.now()}`,
    items: [{ variantId: id, quantity: 1 }, { variantId: id, quantity: 1, comments: "sin sal" }],
  });
  assert.equal(twoLines.status, 400);

  assert.equal((await mine("POST", `/orders/${first.json.order.id}/cancel`, { cancelReason: "Fin de la prueba" })).status, 200);
  assert.equal(await leftInCatalog(id), 3);
  assert.equal((await order(id, 3)).status, 201);
  assert.match((await order(id, 1)).json.message, /se agotó por hoy/);
});

test("al editar un pedido cuenta solo lo que aumenta", opts, async () => {
  const id = await dish(3);
  const saved = (await order(id, 3)).json.order;
  const edit = (quantity) => mine("PUT", `/orders/${saved.id}`, { customerName: saved.customerName, items: [{ variantId: id, quantity }] });
  assert.equal((await edit(4)).status, 400);
  assert.equal((await edit(3)).status, 200);
  assert.equal((await edit(1)).status, 200);
  assert.equal((await edit(3)).status, 200);
});

test("el cliente tampoco puede pasar el límite", opts, async () => {
  const id = await dish(1);
  const customer = await newCustomer("lim");
  const buy = (quantity) =>
    api("POST", `/api/restaurants/public/catalog/${SLUG}/order`, {
      token: customer.token,
      body: { type: "TAKEOUT", customerName: "Limite cliente", deliveryPhone: "0991234567", paymentMethod: "CASH", items: [{ variantId: id, quantity }] },
    });
  const tooMany = await buy(2);
  assert.equal(tooMany.status, 400);
  assert.match(tooMany.json.message, /solo queda 1/);
  const ok = await buy(1);
  assert.equal(ok.status, 201, ok.text.slice(0, 200));
  // Adding to the open order is also counted
  const more = await api("POST", `/api/restaurants/public/catalog/${SLUG}/order`, {
    token: customer.token,
    body: { type: "TAKEOUT", customerName: "Limite cliente", deliveryPhone: "0991234567", paymentMethod: "CASH", addToOrderId: ok.json.order.id, items: [{ variantId: id, quantity: 1 }] },
  });
  assert.equal(more.status, 400);
  assert.match(more.json.message, /se agotó por hoy/);
});

test("si dos piden a la vez el último, solo uno lo consigue", opts, async () => {
  const id = await dish(1);
  const results = await Promise.all([order(id, 1), order(id, 1), order(id, 1)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 400, 400]);
});

test("el límite debe ser un número entero válido", opts, async () => {
  assert.equal((await mine("POST", "/menu/variants", { name: "Mala", price: 2, menuItemId: itemId, stockLimit: -4 })).status, 400);
});

test("la lista de pedidos trae los abiertos y solo los últimos terminados", opts, async () => {
  const id = await dish(null);
  const old = (await order(id, 1)).json.order;
  const cancel = (o) => mine("POST", `/orders/${o.id}/cancel`, { cancelReason: "Fin de la prueba" });
  await cancel(old);
  for (let i = 0; i < 2; i++) await cancel((await order(id, 1)).json.order);
  const open = (await order(id, 1)).json.order;

  const isOpen = (o) => !["DELIVERED", "CANCELLED"].includes(o.status);
  const page = (await mine("GET", "/orders?closed=2")).json;
  assert.ok(page.orders.some((o) => o.id === open.id));
  assert.equal(page.orders.filter((o) => !isOpen(o) && o.paymentStatus !== "REFUND_PENDING").length, 2);
  assert.equal(page.hasMore, true);
  assert.ok(!page.orders.some((o) => o.id === old.id));

  // Searching looks in the whole history, by number or by name
  for (const q of [String(old.id), `#${old.id}`, old.customerName.toLowerCase()]) {
    const found = (await mine("GET", `/orders?closed=2&q=${encodeURIComponent(q)}`)).json;
    assert.ok(found.orders.some((o) => o.id === old.id), q);
    assert.ok(!found.orders.some((o) => o.id === open.id), q);
  }
  const cancelled = (await mine("GET", "/orders?closed=2&status=CANCELLED")).json.orders;
  assert.ok(cancelled.length >= 2 && cancelled.every((o) => o.status === "CANCELLED"));
  await cancel(open);
});

test("al activar un motorizado no sale su contraseña", opts, async () => {
  const admin = await adminSession();
  const driver = await newDriver(admin, "sec");
  const res = await api("POST", `/api/delivery/drivers/${driver.user.id}/toggle-active`, { token: admin.token, body: { isActive: true } });
  assert.equal(res.status, 200);
  assert.ok(!("password" in res.json.driver));
  assert.equal(res.json.driver.isActive, true);
});
