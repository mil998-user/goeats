// Every sold order leaves one sale, its supplies and the right cash (spec 22 Dec 2026, section 5).
// Uses the second restaurant: this file opens and closes its cash register while the others run.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { adminSession, api, configError, login, newCustomer, newDriver } from "./helpers.mjs";

const PHOTO = "data:image/png;base64,iVBORw0KGgo=";
const cents = (n) => Math.round(n * 100) / 100;
const { TEST_OTHER_OWNER_USER: USER, TEST_OTHER_OWNER_PASSWORD: PASSWORD, TEST_OTHER_SLUG: SLUG, TEST_ADMIN_USER } = process.env;
const missing =
  configError || (USER && PASSWORD && SLUG && TEST_ADMIN_USER ? false : "Faltan TEST_OTHER_OWNER_USER, TEST_OTHER_OWNER_PASSWORD, TEST_OTHER_SLUG y TEST_ADMIN_USER.");
const opts = { skip: missing };

let owner;
let admin;
let driver;
let customer;
let restaurant;
let variantId;
let supplyId;
let registerId;
let names = 0;

const PRICE = 10;
const RECIPE = 0.5;
const COST = 2;

const ok = (res, status = 200) => {
  assert.equal(res.status, status, res.text.slice(0, 300));
  return res.json;
};
const mine = (method, path, body) => api(method, `/api${path}`, { token: owner.token, body });
const byDriver = (path, body = {}) => api("POST", `/api/delivery/${path}`, { token: driver.token, body });

const stock = async () => ok(await mine("GET", "/inventory/supplies")).supplies.find((s) => s.id === supplyId).stock;
const movements = async (orderId) => ok(await mine("GET", "/inventory/movements")).movements.filter((m) => m.orderId === orderId);
const sales = async (orderId) => ok(await mine("GET", "/sales")).sales.filter((s) => s.orderId === orderId);
const session = async () => ok(await mine("GET", "/cash/sessions/active")).session;
const incomes = async (sessionId, orderId) =>
  ok(await mine("GET", `/cash/sessions/${sessionId}/transactions`)).transactions.incomes.filter((i) => !orderId || i.orderId === orderId);

async function closeAll() {
  while (await session()) ok(await mine("POST", "/cash/sessions/close", { closeAmount: 0, force: true }));
}
async function openCash(openAmount = 0) {
  await closeAll();
  return ok(await mine("POST", "/cash/sessions/open", { cashRegisterId: registerId, openAmount }), 201).session;
}
const closeCash = async () => ok(await mine("POST", "/cash/sessions/close", { closeAmount: 0, force: true })).summary;

async function place({ type = "DELIVERY", method = "CASH", quantity = 2, ready = true } = {}) {
  const body = {
    type,
    customerName: `Cierre ${++names}`,
    paymentMethod: method,
    deliveryPhone: "0991112233",
    shippingToDriver: true,
    items: [{ variantId, quantity }],
    ...(type === "DELIVERY" ? { deliveryAddress: "Calle de prueba", deliveryLat: restaurant.mapLatitude + 0.004, deliveryLng: restaurant.mapLongitude + 0.004 } : {}),
    ...(method === "TRANSFER" ? { paymentReceipt: PHOTO } : {}),
  };
  const { order } = ok(await api("POST", `/api/restaurants/public/catalog/${SLUG}/order`, { token: customer.token, body }), 201);
  ok(await mine("PUT", `/orders/${order.id}/status`, method === "TRANSFER" ? { status: "PREPARING", paymentStatus: "APPROVED" } : { status: "PREPARING" }));
  if (ready) ok(await mine("PUT", `/orders/${order.id}/status`, { status: "READY" }));
  return order;
}
async function counter(quantity = 3) {
  const { order } = ok(await mine("POST", "/orders", { type: "TAKEOUT", customerName: `Mostrador ${++names}`, items: [{ variantId, quantity }] }), 201);
  ok(await mine("PUT", `/orders/${order.id}/status`, { status: "READY" }));
  return order;
}
// A delivery taken by phone at the register
async function byPhone(quantity) {
  const body = { type: "DELIVERY", customerName: `Teléfono ${++names}`, deliveryAddress: "Calle de prueba", deliveryPhone: "0991112233", shippingCost: 2, items: [{ variantId, quantity }] };
  const { order } = ok(await mine("POST", "/orders", body), 201);
  ok(await mine("PUT", `/orders/${order.id}/status`, { status: "READY" }));
  return order;
}
const charge = (order, extra) => mine("POST", "/sales", { orderId: order.id, docTypeId: 1, ...extra });
async function pickUp(order) {
  ok(await byDriver(`take/${order.id}`, { shippingToDriver: true, acceptExtra: true }));
  ok(await byDriver(`start/${order.id}`));
}
const handOver = (order) => byDriver(`complete/${order.id}`, { pin: order.deliveryPin });

before(async () => {
  if (missing) return;
  [owner, admin, customer] = await Promise.all([login(USER, PASSWORD), adminSession(), newCustomer("cierre")]);
  restaurant = ok(await api("GET", `/api/restaurants/public/catalog/${SLUG}`)).restaurant;
  const [supplyCategory] = ok(await mine("GET", "/inventory/categories")).categories;
  const [unit] = ok(await mine("GET", "/inventory/units")).units;
  supplyId = ok(await mine("POST", "/inventory/supplies", { name: "Insumo de prueba", categoryId: supplyCategory.id, unitId: unit.id, stock: 100, cost: COST }), 201).supply.id;
  const [category] = ok(await mine("GET", "/menu/categories")).categories;
  const { menuItem } = ok(await mine("POST", "/menu/items", { name: "Plato de prueba", categoryId: category.id }), 201);
  variantId = ok(await mine("POST", "/menu/variants", { name: "Unidad", price: PRICE, menuItemId: menuItem.id }), 201).variant.id;
  ok(await mine("POST", `/menu/variants/${variantId}/recipe`, { ingredients: [{ supplyId, quantity: RECIPE }] }));
  registerId = ok(await mine("POST", "/cash/registers", { name: "Caja de cierre" }), 201).register.id;
  driver = await newDriver(admin, "cierre");
  ok(await api("POST", "/api/delivery/recharge", { token: admin.token, body: { driverId: driver.user.id, amount: 100 } }));
  ok(await byDriver("location", { latitude: restaurant.mapLatitude, longitude: restaurant.mapLongitude }));
});

test("entregar 5 platos baja 5 recetas y crea una venta sin el envío", opts, async () => {
  await openCash();
  const start = await stock();
  const order = await place({ quantity: 5 });
  await pickUp(order);
  assert.equal(await stock(), start);
  ok(await handOver(order));
  assert.equal(cents(start - (await stock())), 5 * RECIPE);
  const [sale, ...others] = await sales(order.id);
  assert.equal(others.length, 0);
  assert.equal(sale.total, 5 * PRICE);
  assert.equal(sale.channel, "DELIVERY");
  assert.equal(sale.cashSessionId, null);
  assert.equal(cents(sale.subtotal0 + sale.subtotalTax + sale.taxValue), sale.total);
  const [move, ...rest] = await movements(order.id);
  assert.equal(rest.length, 0);
  assert.deepEqual([move.type, move.reason, move.quantity, move.costUnit], ["OUT", "VENTA", 5 * RECIPE, COST]);
});

test("confirmar la misma entrega dos veces a la vez deja una sola venta", opts, async () => {
  const start = await stock();
  const order = await place();
  await pickUp(order);
  const statuses = (await Promise.all([handOver(order), handOver(order)])).map((r) => r.status).sort();
  assert.deepEqual(statuses, [200, 404]);
  assert.equal((await sales(order.id)).length, 1);
  assert.equal(cents(start - (await stock())), 2 * RECIPE);
});

test("un domicilio entregado sin código también es una venta", opts, async () => {
  const order = await place();
  await pickUp(order);
  ok(await byDriver(`complete/${order.id}`, { withoutPin: true, reason: "El cliente no encuentra su código" }));
  assert.equal((await sales(order.id)).length, 1);
});

test("domicilio en efectivo: la caja sube lo que paga el motorizado, una sola vez", opts, async () => {
  const { id } = await openCash(50);
  const order = await place({ quantity: 2 });
  await pickUp(order);
  ok(await byDriver(`start/${order.id}`));
  assert.deepEqual((await incomes(id, order.id)).map((i) => i.amount), [20]);
  ok(await handOver(order));
  const summary = await closeCash();
  assert.equal(summary.expectedSystemAmount, 70);
  assert.equal(summary.cashSales, 0);
});

test("domicilio por transferencia: venta sin ingreso de caja", opts, async () => {
  const { id } = await openCash();
  const order = await place({ method: "TRANSFER" });
  await pickUp(order);
  ok(await handOver(order));
  assert.equal((await incomes(id, order.id)).length, 0);
  const [sale] = await sales(order.id);
  assert.equal(Number(sale.paymentTransfer), 20);
  assert.deepEqual([sale.paymentCash, sale.paymentCard], [0, 0]);
});

test("sin caja abierta el ingreso espera y entra en la siguiente", opts, async () => {
  await closeAll();
  const order = await place();
  await pickUp(order);
  const { pendingIncomes } = ok(await mine("GET", "/cash/registers"));
  assert.ok(pendingIncomes.total >= 20);
  const { id } = await openCash();
  assert.deepEqual((await incomes(id, order.id)).map((i) => i.amount), [20]);
  assert.equal(ok(await mine("GET", "/cash/registers")).pendingIncomes.count, 0);
  ok(await handOver(order));
});

test("para llevar pagado por transferencia: venta al entregarlo, sin sumar a la caja", opts, async () => {
  await openCash();
  const start = await stock();
  const order = await place({ type: "TAKEOUT", method: "TRANSFER" });
  assert.equal((await sales(order.id)).length, 0);
  ok(await mine("PUT", `/orders/${order.id}/status`, { status: "DELIVERED" }));
  const [sale] = await sales(order.id);
  assert.deepEqual([sale.channel, sale.cashSessionId, sale.total, Number(sale.paymentTransfer)], ["TAKEOUT", null, 20, 20]);
  assert.equal(cents(start - (await stock())), 2 * RECIPE);
  assert.equal((await closeCash()).expectedSystemAmount, 0);
});

test("una cuenta de 30 con 10 en efectivo y 20 en tarjeta suma 10 al cajón", opts, async () => {
  await openCash();
  const order = await counter(3);
  const { sale } = ok(await charge(order, { paymentCash: 10, paymentCard: 20 }), 201);
  assert.deepEqual([sale.total, sale.paymentCash, sale.paymentCard, sale.channel], [30, 10, 20, "REGISTER"]);
  const summary = await closeCash();
  assert.deepEqual([summary.cashSales, summary.expectedSystemAmount], [10, 10]);
});

test("la caja acepta transferencia y rechaza partes que no suman", opts, async () => {
  await openCash();
  const order = await counter(3);
  assert.equal((await charge(order, { paymentCash: 10, paymentTransfer: 19 })).status, 409);
  const { sale } = ok(await charge(order, { paymentTransfer: 30 }), 201);
  assert.equal(Number(sale.paymentTransfer), 30);
  assert.equal((await closeCash()).cashSales, 0);
});

test("cobrar dos veces a la vez deja una sola venta y descuenta una vez", opts, async () => {
  await openCash();
  const start = await stock();
  const order = await counter(2);
  const pay = () => charge(order, { paymentMethod: "01", paymentCash: 20 });
  const statuses = (await Promise.all([pay(), pay()])).map((r) => r.status).sort();
  assert.deepEqual(statuses, [201, 409]);
  assert.equal((await sales(order.id)).length, 1);
  assert.equal(cents(start - (await stock())), 2 * RECIPE);
});

test("cobrar y cancelar a la vez: o hay venta o está cancelado, nunca las dos cosas", opts, async () => {
  await openCash();
  for (let i = 0; i < 5; i++) {
    const order = await counter(1);
    const [paid, cancelled] = await Promise.all([
      charge(order, { paymentCash: PRICE }),
      mine("PUT", `/orders/${order.id}/status`, { status: "CANCELLED", cancelReason: "Prueba de cancelación" }),
    ]);
    assert.deepEqual([paid.status, cancelled.status].sort(), paid.status === 201 ? [201, 409] : [200, 409]);
    assert.equal((await sales(order.id)).length, paid.status === 201 ? 1 : 0);
    assert.deepEqual((await movements(order.id)).map((m) => m.reason), [paid.status === 201 ? "VENTA" : "DESPERDICIO"]);
  }
});

test("cerrar la caja mientras un motorizado retira no pierde su dinero", opts, async () => {
  for (let i = 0; i < 5; i++) {
    const { id } = await openCash();
    const order = await byPhone(1);
    ok(await byDriver(`take/${order.id}`, { shippingToDriver: true, acceptExtra: true }));
    const [started, closed] = await Promise.all([byDriver(`start/${order.id}`), mine("POST", "/cash/sessions/close", { closeAmount: 0, force: true })]);
    ok(started);
    const counted = ok(closed).summary.expectedSystemAmount;
    const inClosed = (await incomes(id, order.id)).length;
    assert.equal(counted, inClosed ? PRICE : 0);
    if (!inClosed) assert.equal((await incomes((await openCash()).id, order.id)).length, 1);
    ok(await handOver(order));
  }
});

test("la venta de la app queda a nombre de la cuenta del cliente", opts, async () => {
  const order = await place({ type: "TAKEOUT", method: "TRANSFER" });
  ok(await mine("PUT", `/orders/${order.id}/status`, { status: "DELIVERED" }));
  const [sale] = await sales(order.id);
  const { user } = ok(await api("GET", "/api/auth/profile", { token: customer.token }));
  assert.deepEqual([sale.client.identification, sale.client.name], [user.cedula, user.name]);
  assert.equal(sale.docType.name, "TICKET");
});

test("cancelar un pedido listo es desperdicio; sin preparar no descuenta nada", opts, async () => {
  const start = await stock();
  const cancel = async (order) => ok(await mine("PUT", `/orders/${order.id}/status`, { status: "CANCELLED", cancelReason: "Prueba de cancelación" }));
  const cooked = await place();
  await cancel(cooked);
  assert.deepEqual((await movements(cooked.id)).map((m) => [m.reason, m.quantity]), [["DESPERDICIO", 2 * RECIPE]]);
  const raw = await place({ ready: false });
  await cancel(raw);
  assert.equal((await movements(raw.id)).length, 0);
  assert.equal(cents(start - (await stock())), 2 * RECIPE);
  assert.equal((await sales(cooked.id)).length, 0);
});

test("si el cliente no sale: desperdicio, sin venta, y el efectivo sigue en caja", opts, async () => {
  const { id } = await openCash();
  const order = await place();
  await pickUp(order);
  ok(await byDriver(`no-show/${order.id}`, { reason: "El cliente no salió a recibir" }));
  assert.equal((await sales(order.id)).length, 0);
  assert.deepEqual((await movements(order.id)).map((m) => m.reason), ["DESPERDICIO"]);
  assert.equal((await incomes(id, order.id)).length, 1);
});

test("el reporte separa caja, para llevar y domicilio", opts, async () => {
  const { summary } = ok(await mine("GET", "/reports/sales"));
  assert.equal(cents(summary.registerTotal + summary.onlineTotal), summary.total);
  assert.equal(cents(summary.channels.REGISTER.total + summary.channels.TAKEOUT.total + summary.channels.DELIVERY.total), summary.total);
  assert.ok(summary.channels.DELIVERY.count > 0 && summary.channels.TAKEOUT.count > 0);
});

test("100 pedidos mixtos cuadran al centavo", opts, async () => {
  const { id } = await openCash(100);
  const startStock = await stock();
  const wallet = async () => ok(await api("GET", "/api/delivery/wallet", { token: driver.token }));
  const { walletBalance: startWallet, costPerOrder } = await wallet();
  let cash = 0;
  let sold = 0;
  let dishes = 0;
  let deliveries = 0;
  const ids = new Set();
  for (let i = 0; i < 100; i++) {
    const quantity = 1 + (i % 4);
    const total = quantity * PRICE;
    // Of every 10: 6 at the register, 3 deliveries by phone and 1 paid by transfer from the app
    // (the server accepts at most 60 orders from the app per connection every 15 minutes)
    const kind = i % 10;
    let order;
    if (kind < 6) {
      order = await counter(quantity);
      const inCash = kind % 2 ? 3.33 : total;
      ok(await charge(order, { paymentCash: inCash, paymentCard: cents(total - inCash) }), 201);
      cash += inCash;
    } else if (i % 20 === 9) {
      order = await place({ type: "TAKEOUT", method: "TRANSFER", quantity });
      ok(await mine("PUT", `/orders/${order.id}/status`, { status: "DELIVERED" }));
    } else {
      order = kind === 9 ? await place({ method: "TRANSFER", quantity }) : await byPhone(quantity);
      await pickUp(order);
      ok(await handOver(order));
      if (kind !== 9) cash += total;
      deliveries++;
    }
    ids.add(order.id);
    sold += total;
    dishes += quantity;
  }
  const list = ok(await mine("GET", "/sales")).sales.filter((s) => ids.has(s.orderId));
  assert.equal(list.length, 100);
  assert.equal(cents(list.reduce((sum, s) => sum + s.total, 0)), sold);
  assert.equal(cents(list.reduce((sum, s) => sum + s.paymentCash + s.paymentCard + Number(s.paymentTransfer), 0)), sold);
  assert.equal(cents(startStock - (await stock())), cents(dishes * RECIPE));
  assert.equal(cents(startWallet - (await wallet()).walletBalance), cents(deliveries * costPerOrder));
  assert.equal((await incomes(id)).length, 30);
  assert.equal(cents((await closeCash()).expectedSystemAmount), cents(100 + cash));
});
