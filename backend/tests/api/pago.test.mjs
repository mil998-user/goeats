// Plus paid with PayPhone, against a fake PayPhone on this machine (nothing leaves it). Start the API with
// PAYPHONE_TOKEN=prueba PAYPHONE_STORE_ID=prueba PAYPHONE_API_URL=http://127.0.0.1:PORT and run with TEST_PAYPHONE_PORT=PORT.
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { adminSession, api, configError, login, newCustomer, ownerSession, TEST_PASSWORD, testCedula } from "./helpers.mjs";

const PORT = Number(process.env.TEST_PAYPHONE_PORT || 0);
const opts = { skip: configError || (!PORT && "Falta TEST_PAYPHONE_PORT (PayPhone de prueba).") };
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const prepared = [];
const paid = new Map(); // id → what Confirm answers
let nextId = Math.floor(Math.random() * 1e9);
const confirmCalls = []; // One entry per question, with the payment it asked for
let broken = false;
let server, admin, customer, plan;

before(async () => {
  if (opts.skip) return;
  server = http.createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw || "{}");
    const send = (status, json) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(json));
    if (req.url === "/api/button/Prepare") {
      prepared.push({ ...body, auth: req.headers.authorization });
      return send(200, { paymentId: "x", payWithPayPhone: `http://127.0.0.1:${PORT}/app`, payWithCard: `http://127.0.0.1:${PORT}/card/${prepared.length}` });
    }
    confirmCalls.push(body.clientTxId);
    if (broken) return send(503, {});
    const answer = paid.get(body.id);
    return answer ? send(200, answer) : send(400, { message: "La transacción no existe", errorCode: 20 });
  });
  await new Promise((resolve) => server.listen(PORT, "127.0.0.1", resolve));
  admin = await adminSession();
  customer = await newCustomer("pago");
  plan = (await api("GET", "/api/saas/plans", { token: customer.token })).json.plans.find((p) => p.type === "PLUS_SUBSCRIPTION");
});
after(() => server?.close());
beforeEach(() => {
  broken = false;
});

const start = async () => {
  const res = await api("POST", "/api/payments", { token: customer.token, body: { planName: plan.name, amount: plan.amount } });
  assert.equal(res.status, 201, res.text);
  return { id: res.json.payment.id, payUrl: res.json.payUrl, cents: prepared.find((p) => p.clientTransactionId === res.json.payment.id).amount };
};
const pay = (payment, answer = {}) => {
  const id = ++nextId;
  paid.set(id, { statusCode: 3, transactionStatus: "Approved", clientTransactionId: payment.id, amount: payment.cents, currency: "USD", transactionId: id, ...answer });
  return id;
};
const back = (payment, id) => api("POST", "/api/payments/payphone/return", { body: { id: String(id), clientTransactionId: payment.id } });
const isPlus = async () => (await api("GET", "/api/auth/profile", { token: customer.token })).json.user.isPlus;
const purchases = async () => (await api("GET", "/api/saas/my", { token: customer.token })).json;
const removePlus = () => api("POST", `/api/saas/customers/${customer.user.id}/toggle-plus`, { token: admin.token, body: { isPlus: false } });

test("el precio lo pone el servidor y las partes suman el total", opts, async () => {
  const wrong = await api("POST", "/api/payments", { token: customer.token, body: { planName: plan.name, amount: 0.01 } });
  assert.equal(wrong.status, 409);
  const payment = await start();
  const sent = prepared.at(-1);
  assert.equal(sent.amount, Math.round(plan.amount * 100));
  assert.equal(sent.amountWithoutTax + sent.amountWithTax + sent.tax + sent.service + sent.tip, sent.amount);
  assert.match(sent.auth, /^bearer /i);
  assert.match(sent.responseUrl, /\/pago\/payphone$/);
  assert.ok(sent.clientTransactionId.length <= 50);
  assert.equal((await start()).id, payment.id); // Two taps, one charge
  assert.equal((await api("GET", `/api/payments/${payment.id}`, { token: customer.token })).json.payment.status, "OPEN");
  // The staff works with accounts of the restaurant: Plus is personal
  const username = `cajaplus${Date.now()}`;
  const owner = await ownerSession();
  assert.equal((await api("POST", "/api/auth/register-staff", { token: owner.token, body: { username, password: TEST_PASSWORD, name: "Caja Prueba", role: "CAJERO" } })).status, 201);
  const staff = await login(username, TEST_PASSWORD);
  assert.equal((await api("POST", "/api/payments", { token: staff.token, body: { planName: plan.name } })).status, 403);
});

test("la compra con tarjeta ya no se aprueba con un número que mande el teléfono", opts, async () => {
  const res = await api("POST", "/api/saas/purchase", { token: customer.token, body: { type: "PLUS_SUBSCRIPTION", planName: plan.name, amount: plan.amount, paymentMethod: "CARD", payphoneTransactionId: "INVENTADO-1" } });
  assert.equal(res.status, 400);
  assert.equal(await isPlus(), false);
});

test("un número equivocado o de otro pago no activa nada ni bloquea el pago", opts, async () => {
  const payment = await start();
  assert.equal((await back(payment, 999)).json.payment.status, "OPEN");
  const foreign = pay({ id: "GE-de-otro", cents: payment.cents });
  assert.equal((await back(payment, foreign)).json.payment.status, "OPEN");
  assert.equal((await back({ id: "GE-inventado" }, 1)).status, 400);
  assert.equal((await back({ id: `GE-${"0".repeat(32)}` }, 1)).status, 404);
  assert.equal(await isPlus(), false);
});

test("cancelar no activa, y se puede volver a intentar", opts, async () => {
  const payment = await start();
  assert.equal((await back(payment, pay(payment, { statusCode: 2 }))).json.payment.status, "CANCELED");
  assert.equal(await isPlus(), false);
  assert.notEqual((await start()).id, payment.id);
});

test("un pago aprobado activa el Plus una sola vez, aunque la página se cargue muchas veces", opts, async () => {
  const payment = await start();
  const id = pay(payment);
  const answers = await Promise.all([back(payment, id), back(payment, id), back(payment, id)]);
  // The page may ask twice at once: nobody who paid can read "not completed"
  assert.ok(answers.every((a) => ["PAID", "CONFIRMING"].includes(a.json.payment.status)), JSON.stringify(answers.map((a) => a.json)));
  assert.equal((await back(payment, id)).json.payment.status, "PAID");
  assert.equal(await isPlus(), true);
  const { orders, plusEndsAt } = await purchases();
  assert.equal(orders.filter((o) => o.status === "APPROVED").length, 1);
  assert.ok(new Date(plusEndsAt) > new Date());

  // Renewing early adds the time after what is left
  const again = await start();
  await back(again, pay(again));
  assert.ok(new Date((await purchases()).plusEndsAt) > new Date(plusEndsAt));
  await removePlus();
});

test("un pago aprobado por otro valor no activa nada y queda para el administrador", opts, async () => {
  const payment = await start();
  assert.equal((await back(payment, pay(payment, { amount: 1 }))).json.payment.status, "REVIEW");
  assert.equal(await isPlus(), false);
  const { orders } = await purchases();
  const pending = orders.find((o) => o.status === "PENDING");
  assert.equal(pending.paymentMethod, "CARD");
  assert.notEqual((await api("POST", `/api/saas/my/${pending.id}/cancel`, { token: customer.token })).status, 200);
  const seen = (await api("GET", "/api/saas/orders", { token: admin.token })).json.orders.find((o) => o.id === pending.id);
  assert.match(seen.warning, /PayPhone/);
  assert.equal((await api("POST", `/api/saas/orders/${pending.id}/reject`, { token: admin.token })).status, 200);
});

test("si PayPhone no responde, el servidor vuelve a preguntar solo", { ...opts, timeout: 90000 }, async () => {
  const payment = await start();
  const id = pay(payment);
  broken = true;
  assert.equal((await back(payment, id)).json.payment.status, "CONFIRMING");
  assert.equal(await isPlus(), false);
  broken = false;
  const asked = () => confirmCalls.filter((c) => c === payment.id).length;
  const calls = asked();
  const until = Date.now() + 75000;
  let status = "";
  while (Date.now() < until && status !== "PAID") {
    await wait(2000);
    status = (await api("GET", `/api/payments/${payment.id}`, { token: customer.token })).json.payment.status;
  }
  assert.equal(status, "PAID");
  assert.equal(asked(), calls + 1);
  assert.equal(await isPlus(), true);
});

// Dates of a restaurant are moved in the database, so this one needs a test database on this machine
const localDb = /@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL || "");
test("la tarjeta activa la suscripción de un local suspendido una sola vez y no da Plus al dueño", { skip: opts.skip || (!localDb && "Falta DATABASE_URL de prueba.") }, async () => {
  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient();
  const slug = `tarjeta-${Date.now()}`;
  await api("POST", "/api/auth/register-owner", { body: { username: slug, cedula: testCedula(), password: TEST_PASSWORD, name: "Dueño Tarjeta", email: `${slug}@example.test`, restaurantName: slug, slug, phone: "0991234567" } });
  const { id } = await db.restaurant.findUnique({ where: { slug } });
  try {
    await api("POST", `/api/restaurants/${id}/approve`, { token: admin.token, body: {} });
    const owner = await login(slug, TEST_PASSWORD);
    const old = new Date(Date.now() - 60 * 86400000);
    await db.restaurant.update({ where: { id }, data: { planFreeUntil: old, planPausedAt: new Date() } });
    const mine = async () => (await api("GET", "/api/restaurant-plan/mine", { token: owner.token })).json;
    const { offer } = await mine();
    const res = await api("POST", "/api/restaurant-plan/pay", { token: owner.token, body: { plan: "ANNUAL", amount: offer.annual.amount } });
    assert.equal(res.status, 201, res.text);
    const sent = prepared.find((p) => p.clientTransactionId === res.json.payment.id);
    assert.equal(sent.amount, Math.round(offer.annual.amount * 100));
    const payment = { id: res.json.payment.id, cents: sent.amount };
    const payId = pay(payment);
    await Promise.all([back(payment, payId), back(payment, payId)]);
    assert.equal((await back(payment, payId)).json.payment.type, "RESTAURANT_PLAN");
    const plan = await mine();
    assert.equal(plan.status, "PAID");
    const days = (new Date(plan.endsAt) - Date.now()) / 86400000;
    assert.ok(days > 364 && days < 367, String(days));
    assert.equal(plan.payments.length, 1);
    assert.equal((await db.user.findUnique({ where: { username: slug } })).isPlus, false);
  } finally {
    await db.restaurant.update({ where: { id }, data: { isActive: false } });
    await db.$disconnect();
  }
});
