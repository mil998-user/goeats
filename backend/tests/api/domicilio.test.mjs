// Money of a delivery from the order to the driver's wallet (rule of 22 Dec 2026)
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { adminSession, api, catalogVariant, configError, newCustomer, newDriver, ownerSession, SLUG } from "./helpers.mjs";

const ORDER = `/api/restaurants/public/catalog/${SLUG}/order`;
const PHOTO = "data:image/png;base64,iVBORw0KGgo=";
const cents = (n) => Math.round(n * 100) / 100;
const missing =
  configError ||
  (process.env.TEST_OWNER_USER && process.env.TEST_ADMIN_USER
    ? false
    : "Faltan TEST_OWNER_USER, TEST_OWNER_PASSWORD, TEST_ADMIN_USER y TEST_ADMIN_PASSWORD.");
const opts = { skip: missing };

let owner;
let admin;
let driver;
let customer;
let plusCustomer;
let restaurant;
let variant;
let point;
let costPerOrder;
// Two identical orders in a row are rejected as duplicates, so each one has its own quantity
let quantity = 0;

const ok = (res, status = 200) => {
  assert.equal(res.status, status, res.text.slice(0, 300));
  return res.json;
};
const recharge = async (id, amount) => ok(await api("POST", "/api/delivery/recharge", { token: admin.token, body: { driverId: id, amount } }));
const wallet = async (who) => ok(await api("GET", "/api/delivery/wallet", { token: who.token }));
const standAtRestaurant = async (who) =>
  ok(await api("POST", "/api/delivery/location", { token: who.token, body: { latitude: restaurant.mapLatitude, longitude: restaurant.mapLongitude } }));

async function placeReady({ method = "CASH", plus = false, amount, oldWeb = false } = {}) {
  const body = {
    type: "DELIVERY",
    customerName: "Prueba domicilio",
    paymentMethod: method,
    deliveryAddress: "Calle de prueba",
    deliveryPhone: "0991112233",
    deliveryLat: point.lat,
    deliveryLng: point.lng,
    items: [{ variantId: variant.id, quantity: amount ?? ++quantity }],
    ...(method === "TRANSFER" ? { paymentReceipt: PHOTO } : {}),
    ...(oldWeb ? {} : { shippingToDriver: true }),
  };
  const { order } = ok(await api("POST", ORDER, { token: (plus ? plusCustomer : customer).token, body }), 201);
  const accept = method === "TRANSFER" ? { status: "PREPARING", paymentStatus: "APPROVED" } : { status: "PREPARING" };
  ok(await api("PUT", `/api/orders/${order.id}/status`, { token: owner.token, body: accept }));
  ok(await api("PUT", `/api/orders/${order.id}/status`, { token: owner.token, body: { status: "READY" } }));
  return order;
}

async function deliver({ withoutPin = false, ...options } = {}) {
  const order = await placeReady(options);
  const before = (await wallet(driver)).walletBalance;
  const offers = ok(await api("GET", "/api/delivery/available", { token: driver.token })).orders;
  ok(await api("POST", `/api/delivery/take/${order.id}`, { token: driver.token, body: { shippingToDriver: true } }));
  const active = ok(await api("GET", "/api/delivery/active", { token: driver.token })).orders.find((o) => o.id === order.id);
  ok(await api("POST", `/api/delivery/start/${order.id}`, { token: driver.token, body: {} }));
  const complete = await api("POST", `/api/delivery/complete/${order.id}`, {
    token: driver.token,
    body: withoutPin ? { withoutPin: true, reason: "El cliente no encuentra su código" } : { pin: order.deliveryPin },
  });
  ok(complete);
  const { walletBalance: after, transactions } = await wallet(driver);
  return { order, offer: offers.find((o) => o.id === order.id), active, before, after, transactions, complete };
}

before(async () => {
  if (missing) return;
  [owner, admin, customer, plusCustomer] = await Promise.all([ownerSession(), adminSession(), newCustomer("dom"), newCustomer("plus")]);
  ({ variant, restaurant } = await catalogVariant());
  point = { lat: restaurant.mapLatitude + 0.004, lng: restaurant.mapLongitude + 0.004 };
  ok(await api("POST", `/api/saas/customers/${plusCustomer.user.id}/toggle-plus`, { token: admin.token }));
  driver = await newDriver(admin, "dom");
  await recharge(driver.user.id, 50);
  await standAtRestaurant(driver);
  ({ costPerOrder } = await wallet(driver));
});

test("efectivo: el local recibe toda la comida y solo se descuenta tomar el pedido", opts, async () => {
  const r = await deliver({ method: "CASH" });
  const food = cents(r.order.total - r.order.shippingCost);
  assert.ok(r.order.shippingCost > 0);
  assert.equal(r.active.financialBreakdown.providerPay, food);
  assert.equal(r.active.financialBreakdown.collectFromCustomer, r.order.total);
  assert.equal(r.active.financialBreakdown.driverEarnings, r.order.shippingCost);
  assert.deepEqual(r.offer.financialBreakdown, r.active.financialBreakdown);
  assert.equal(cents(r.before - r.after), costPerOrder);
  const mine = r.transactions.filter((t) => t.orderId === r.order.id);
  assert.deepEqual(mine.map((t) => t.type), ["COMMISSION_DEDUCTION"]);
});

test("transferencia: el motorizado cobra solo el envío", opts, async () => {
  const r = await deliver({ method: "TRANSFER" });
  assert.equal(r.active.financialBreakdown.providerPay, 0);
  assert.equal(r.active.financialBreakdown.collectFromCustomer, r.order.shippingCost);
  assert.equal(cents(r.before - r.after), costPerOrder);
});

test("Plus: GoEats paga la tarifa y no cobra por tomar", opts, async () => {
  const r = await deliver({ method: "CASH", plus: true });
  assert.equal(r.order.shippingCost, 0);
  assert.ok(r.after > r.before);
  assert.equal(cents(r.after - r.before), r.active.financialBreakdown.driverEarnings);
  assert.deepEqual(r.offer.financialBreakdown, r.active.financialBreakdown);
  assert.equal(r.transactions.find((t) => t.orderId === r.order.id).type, "PLUS_BONUS");
});

test("con el saldo justo del cargo se puede tomar un pedido grande en efectivo", opts, async () => {
  const fresh = await newDriver(admin, "justo");
  await recharge(fresh.user.id, costPerOrder);
  await standAtRestaurant(fresh);
  const order = await placeReady({ amount: 20 });
  ok(await api("POST", `/api/delivery/take/${order.id}`, { token: fresh.token, body: {} }));
  assert.equal((await wallet(fresh)).walletBalance, 0);
});

test("sin código en un pedido normal no hay pago que revisar", opts, async () => {
  const r = await deliver({ method: "CASH", withoutPin: true });
  assert.doesNotMatch(r.complete.json.message, /pago queda en revisión/i);
  const { incidents } = ok(await api("GET", "/api/delivery/incidents", { token: admin.token }));
  const incident = incidents.find((i) => i.order.id === r.order.id);
  assert.equal(incident.heldAmount, 0);
  ok(await api("POST", `/api/delivery/incidents/${incident.id}/review`, { token: admin.token, body: { note: "Revisado" } }));
});

test("sin código en Plus el pago espera la decisión de GoEats", opts, async () => {
  const r = await deliver({ method: "CASH", plus: true, withoutPin: true });
  const earnings = r.active.financialBreakdown.driverEarnings;
  assert.match(r.complete.json.message, /pago queda en revisión/i);
  assert.equal(r.after, r.before);
  const { incidents } = ok(await api("GET", "/api/delivery/incidents", { token: admin.token }));
  const incident = incidents.find((i) => i.order.id === r.order.id);
  assert.equal(incident.heldAmount, earnings);
  const review = `/api/delivery/incidents/${incident.id}/review`;
  assert.equal((await api("POST", review, { token: admin.token, body: { note: "Falta decidir" } })).status, 400);
  ok(await api("POST", review, { token: admin.token, body: { decision: "PAY" } }));
  const paid = await wallet(driver);
  assert.equal(cents(paid.walletBalance - r.after), earnings);
  assert.equal(paid.transactions.filter((t) => t.orderId === r.order.id).length, 1);
});

test("pasar un pedido devuelve el cargo una sola vez", opts, async () => {
  const order = await placeReady();
  const start = (await wallet(driver)).walletBalance;
  for (let i = 0; i < 2; i++) {
    ok(await api("POST", `/api/delivery/take/${order.id}`, { token: driver.token, body: {} }));
    assert.equal(cents(start - (await wallet(driver)).walletBalance), costPerOrder);
    ok(await api("POST", `/api/delivery/pass/${order.id}`, { token: driver.token, body: { reason: "Se me dañó la moto hoy" } }));
    assert.equal(cents((await wallet(driver)).walletBalance), cents(start));
  }
  const mine = (await wallet(driver)).transactions.filter((t) => t.orderId === order.id);
  assert.equal(mine.length, 4);
});

test("caja: cobra el total exacto e ignora la propina", opts, async () => {
  const active = await api("GET", "/api/cash/sessions/active", { token: owner.token });
  if (!active.json?.session) {
    let [register] = ok(await api("GET", "/api/cash/registers", { token: owner.token })).registers;
    register ??= ok(await api("POST", "/api/cash/registers", { token: owner.token, body: { name: "Caja de prueba" } }), 201).register;
    ok(await api("POST", "/api/cash/sessions/open", { token: owner.token, body: { cashRegisterId: register.id, openAmount: 10 } }), 201);
  }
  const body = { type: "TAKEOUT", customerName: "Mostrador", items: [{ variantId: variant.id, quantity: 2 }] };
  const { order } = ok(await api("POST", "/api/orders", { token: owner.token, body }), 201);
  const sale = await api("POST", "/api/sales", {
    token: owner.token,
    body: { orderId: order.id, docTypeId: 1, paymentMethod: "01", paymentCash: order.total, tip: 2 },
  });
  assert.equal(sale.status, 201, sale.text.slice(0, 300));
  assert.equal(sale.json.sale.total, order.total);
});

test("nadie puede fijar una comisión al local", opts, async () => {
  const save = (body) => api("PUT", `/api/restaurants/${restaurant.id}`, { token: admin.token, body });
  const current = ok(await save({})).restaurant.deliveryCommissionPercentage;
  ok(await save({ deliveryCommissionPercentage: current + 1 }));
  assert.equal(ok(await save({})).restaurant.deliveryCommissionPercentage, current);
  const r = await deliver({ method: "CASH" });
  assert.equal(r.active.financialBreakdown.providerPay, cents(r.order.total - r.order.shippingCost));
  assert.equal((await api("GET", "/api/delivery/restaurant-balances", { token: admin.token })).status, 404);
});

test("el saldo de un motorizado nuevo coincide con sus movimientos", opts, async () => {
  const fresh = await newDriver(admin, "saldo");
  await recharge(fresh.user.id, 5);
  await standAtRestaurant(fresh);
  const order = await placeReady();
  ok(await api("POST", `/api/delivery/take/${order.id}`, { token: fresh.token, body: {} }));
  ok(await api("POST", `/api/delivery/start/${order.id}`, { token: fresh.token, body: {} }));
  ok(await api("POST", `/api/delivery/complete/${order.id}`, { token: fresh.token, body: { pin: order.deliveryPin } }));
  const { drivers } = ok(await api("GET", "/api/delivery/drivers", { token: admin.token }));
  assert.equal(drivers.find((d) => d.id === fresh.user.id).walletDifference, 0);
});

test("si el Plus termina antes de que lo tomen, el motorizado gana lo mismo y no paga por tomar", opts, async () => {
  const toggle = () => api("POST", `/api/saas/customers/${plusCustomer.user.id}/toggle-plus`, { token: admin.token });
  const order = await placeReady({ plus: true });
  const start = (await wallet(driver)).walletBalance;
  ok(await toggle());
  try {
    ok(await api("POST", `/api/delivery/take/${order.id}`, { token: driver.token, body: {} }));
    assert.equal((await wallet(driver)).walletBalance, start);
    const active = ok(await api("GET", "/api/delivery/active", { token: driver.token })).orders.find((o) => o.id === order.id);
    assert.ok(active.financialBreakdown.driverEarnings > 0);
    ok(await api("POST", `/api/delivery/start/${order.id}`, { token: driver.token, body: {} }));
    ok(await api("POST", `/api/delivery/complete/${order.id}`, { token: driver.token, body: { pin: order.deliveryPin } }));
    assert.equal(cents((await wallet(driver)).walletBalance - start), active.financialBreakdown.driverEarnings);
  } finally {
    ok(await toggle());
  }
});

test("un domicilio del local sin envío usa la tarifa base, y con envío 0 no cuesta tomarlo", opts, async () => {
  const place = async (extra) => {
    const body = { type: "DELIVERY", customerName: "Por teléfono", deliveryAddress: "Calle de prueba", deliveryPhone: "0991112233", items: [{ variantId: variant.id, quantity: ++quantity }], ...extra };
    const { order } = ok(await api("POST", "/api/orders", { token: owner.token, body }), 201);
    ok(await api("PUT", `/api/orders/${order.id}/status`, { token: owner.token, body: { status: "READY" } }));
    return order;
  };
  const { rate } = ok(await api("GET", "/api/delivery/available", { token: driver.token }));
  assert.equal((await place({})).shippingCost, rate.basePrice);
  const free = await place({ shippingCost: 0 });
  const start = (await wallet(driver)).walletBalance;
  ok(await api("POST", `/api/delivery/take/${free.id}`, { token: driver.token, body: { shippingToDriver: true } }));
  assert.equal((await wallet(driver)).walletBalance, start);
  ok(await api("POST", `/api/delivery/pass/${free.id}`, { token: driver.token, body: { reason: "Prueba de pedido sin envío" } }));
  assert.equal((await wallet(driver)).walletBalance, start);
});

test("transferencia desde una web antigua: el envío ya fue al local y nadie lo cobra dos veces", opts, async () => {
  const r = await deliver({ method: "TRANSFER", oldWeb: true });
  assert.equal(r.active.financialBreakdown.collectFromCustomer, 0);
  assert.equal(cents(r.after - r.before), cents(r.order.shippingCost - costPerOrder));
});

test("un motorizado con la pantalla antigua debe actualizar antes de tomar una transferencia", opts, async () => {
  const order = await placeReady({ method: "TRANSFER" });
  const take = (body) => api("POST", `/api/delivery/take/${order.id}`, { token: driver.token, body });
  const old = await take({});
  assert.equal(old.status, 409);
  assert.match(old.json.message, /Actualiza la página/);
  ok(await take({ shippingToDriver: true }));
  const active = ok(await api("GET", "/api/delivery/active", { token: driver.token })).orders.find((o) => o.id === order.id);
  // The old screen reads these names; without them it goes blank
  for (const name of ["providerPayAmount", "appCommissionFromProvider", "driverBonus"]) assert.equal(typeof active.financialBreakdown[name], "number", name);
  ok(await api("POST", `/api/delivery/pass/${order.id}`, { token: driver.token, body: { reason: "Fin de la prueba" } }));
});
