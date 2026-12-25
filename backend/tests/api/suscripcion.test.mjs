// Subscription of the restaurants: free stage, payment, automatic suspension and reopening.
// It moves dates in the database, so it also needs DATABASE_URL of a test database on this machine.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { adminSession, api, configError, login, newCustomer, TEST_PASSWORD, testCedula } from "./helpers.mjs";

const localDb = /@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL || "");
const opts = { skip: configError || (!localDb && "Falta DATABASE_URL de una base de prueba en este equipo.") };
const DAY = 86400000;
const inDays = (days) => new Date(Date.now() + days * DAY);
const RECEIPT = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
let db, admin, owner, id, slug, saved;

const mine = async () => (await api("GET", "/api/restaurant-plan/mine", { token: owner.token })).json;
const all = async () => (await api("GET", "/api/restaurant-plan", { token: admin.token })).json;
const setDates = (data) => db.restaurant.update({ where: { id }, data });
const save = (change = {}) => api("PUT", "/api/restaurant-plan/settings", { token: admin.token, body: { ...saved, ...change } });
const transfer = (body) => api("POST", "/api/restaurant-plan/transfer", { token: owner.token, body: { paymentReceipt: RECEIPT, ...body } });
const answer = async (action) => {
  const order = (await api("GET", "/api/saas/orders", { token: admin.token })).json.orders.find((o) => o.restaurantId === id && o.status === "PENDING");
  return api("POST", `/api/saas/orders/${order.id}/${action}`, { token: admin.token, body: {} });
};
const day = (value) => (value ? new Date(new Date(value).getTime() - 5 * 3600000).toISOString().slice(0, 10) : null);
const near = (value, date) => assert.ok(Math.abs(new Date(value) - date) < 60000, `${value} ≠ ${date.toISOString()}`);

before(async () => {
  if (opts.skip) return;
  const { PrismaClient } = await import("@prisma/client");
  db = new PrismaClient();
  admin = await adminSession();
  const { settings } = await all();
  saved = { ...settings, promoEndsAt: day(settings.promoEndsAt), freeUntil: day(settings.freeUntil) };
  slug = `plan-${Date.now()}`;
  await api("POST", "/api/auth/register-owner", { body: { username: slug, cedula: testCedula(), password: TEST_PASSWORD, name: "Dueño Plan", email: `${slug}@example.test`, restaurantName: `Local ${slug}`, slug, phone: "0991234567" } });
  id = (await db.restaurant.findUnique({ where: { slug } })).id;
  assert.equal((await api("POST", `/api/restaurants/${id}/approve`, { token: admin.token, body: {} })).status, 200);
  owner = await login(slug, TEST_PASSWORD);
});
after(async () => {
  if (opts.skip) return;
  assert.equal((await save()).status, 200);
  await db.restaurant.updateMany({ where: { OR: [{ id }, { parentId: id }] }, data: { isActive: false } });
  await db.$disconnect();
});

test("un local nuevo entra gratis y no puede pagar lo que no debe", opts, async () => {
  if (saved.freeMode !== "OPEN") return;
  const plan = await mine();
  assert.deepEqual([plan.status, plan.endsAt], ["FREE", null]);
  assert.ok((await db.restaurant.findUnique({ where: { id } })).planStartedAt);
  assert.equal((await transfer({ plan: "MONTHLY", amount: plan.offer.monthly.amount })).status, 409);
});

test("solo el administrador ve y cambia los precios, y la web muestra los de hoy", opts, async () => {
  const customer = await newCustomer("plan");
  for (const { token } of [owner, customer]) {
    assert.equal((await api("GET", "/api/restaurant-plan", { token })).status, 403);
    assert.equal((await api("PUT", "/api/restaurant-plan/settings", { token, body: saved })).status, 403);
    assert.equal((await api("POST", `/api/restaurant-plan/restaurants/${id}/gift`, { token, body: { days: 5 } })).status, 403);
  }
  assert.equal((await api("GET", "/api/restaurant-plan/mine", { token: customer.token })).status, 403);
  assert.equal((await save({ monthlyPrice: 0 })).status, 400);
  assert.equal((await save({ monthlyPrice: 12, annualPrice: 120, promoPercent: 50, promoEndsAt: day(inDays(10)) })).status, 200);
  const offer = (await api("GET", "/api/site/terms")).json.restaurantPlan;
  assert.deepEqual([offer.monthly, offer.annual.amount, offer.promo.percent], [{ regular: 12, amount: 6 }, 60, 50]);
  assert.equal((await save()).status, 200);
});

test("vencido no se suspende hasta que pasen los días de espera; después sí, y pagar lo abre", opts, async () => {
  const price = (await mine()).offer.monthly.amount;
  await setDates({ planFreeUntil: inDays(-1) });
  assert.equal((await save({ graceDays: 5 })).status, 200);
  assert.equal((await mine()).status, "OVERDUE");
  assert.equal((await api("GET", "/api/menu/categories", { token: owner.token })).status, 200);

  await setDates({ planFreeUntil: inDays(-9) });
  await save({ graceDays: 5 });
  assert.equal((await mine()).status, "PAUSED");
  // Nobody sees it, the system is closed, and paying still works
  assert.equal((await api("GET", `/api/restaurants/public/catalog/${slug}`)).status, 404);
  const closed = await api("GET", "/api/menu/categories", { token: owner.token });
  assert.deepEqual([closed.status, closed.json.code], [402, "PLAN_PAUSED"]);
  assert.equal((await api("GET", "/api/restaurant-plan/status", { token: owner.token })).json.paused, true);
  assert.equal((await login(slug, TEST_PASSWORD)).user.id, owner.user.id);

  assert.equal((await transfer({ plan: "MONTHLY", amount: price + 1 })).status, 409);
  assert.equal((await transfer({ plan: "GRATIS", amount: price })).status, 400);
  assert.equal((await transfer({ plan: "MONTHLY", amount: price, paymentReceipt: "nada" })).status, 400);
  const twice = await Promise.all([1, 2].map(() => transfer({ plan: "MONTHLY", amount: price })));
  assert.deepEqual(twice.map((r) => r.status).sort(), [201, 409]);
  assert.equal((await mine()).status, "PAUSED"); // Sending a photo is not paying
  assert.equal((await answer("approve")).status, 200);

  const plan = await mine();
  assert.equal(plan.status, "PAID");
  assert.ok(new Date(plan.endsAt) > inDays(27));
  assert.equal(day(plan.payments[0].coversUntil), day(plan.endsAt));
  assert.equal((await api("GET", "/api/menu/categories", { token: owner.token })).status, 200);
  assert.equal((await api("GET", `/api/restaurants/public/catalog/${slug}`)).status, 200);
});

test("con un comprobante en revisión no se suspende; si se rechaza, sí", opts, async () => {
  await setDates({ planFreeUntil: inDays(-40), planPaidUntil: inDays(-1), planPausedAt: null });
  const price = (await mine()).offer.annual.amount;
  assert.equal((await transfer({ plan: "ANNUAL", amount: price })).status, 201);
  await setDates({ planPaidUntil: inDays(-20) });
  await save();
  assert.equal((await mine()).status, "OVERDUE");
  assert.equal((await answer("reject")).status, 200);
  await save();
  assert.equal((await mine()).status, "PAUSED");
});

test("un pedido en curso espera un día antes de suspender", opts, async () => {
  const order = await db.order.create({ data: { restaurantId: id, type: "TAKEOUT", status: "PREPARING", customerName: "Cliente", total: 5 } });
  await setDates({ planPausedAt: null, planPaidUntil: inDays(-saved.graceDays - 1) });
  await save();
  assert.equal((await mine()).status, "OVERDUE");
  await db.order.update({ where: { id: order.id }, data: { status: "CANCELLED" } });
  await save();
  assert.equal((await mine()).status, "PAUSED");
});

test("los días de regalo abren el local y no salen como un pago", opts, async () => {
  const gift = (days) => api("POST", `/api/restaurant-plan/restaurants/${id}/gift`, { token: admin.token, body: { days } });
  for (const bad of [0, 366, 1.5, "10"]) assert.equal((await gift(bad)).status, 400);
  await Promise.all([gift(10), gift(10)]); // Two at once add up
  const plan = await mine();
  assert.equal(plan.status, "PAID");
  near(plan.endsAt, inDays(20));
  assert.ok(!(await api("GET", "/api/saas/orders", { token: admin.token })).json.orders.some((o) => o.paymentMethod === "GIFT"));
  assert.equal((await all()).restaurants.find((r) => r.id === id).status, "PAID");
});

test("el dueño puede abrir el pago con tarjeta y otro no lo puede ver", opts, async () => {
  const { offer } = await mine();
  const res = await api("POST", "/api/restaurant-plan/pay", { token: owner.token, body: { plan: "MONTHLY", amount: offer.monthly.amount } });
  // Without the fake PayPhone listening it answers 502, never a charge
  assert.ok([201, 502, 409].includes(res.status), res.text);
  if (res.status !== 201) return;
  assert.equal(res.json.payment.type, "RESTAURANT_PLAN");
  assert.equal((await api("GET", `/api/payments/${res.json.payment.id}`, { token: owner.token })).status, 200);
  const other = await newCustomer("miron");
  assert.equal((await api("GET", `/api/payments/${res.json.payment.id}`, { token: other.token })).status, 404);
});

test("un solo pago cubre la central y sus sucursales, y el tiempo pagado se reparte", opts, async () => {
  for (const bad of [{ branchMonthlyPrice: -1 }, { branchMonthlyPrice: null }, { branchMonthlyPrice: 5, branchAnnualPrice: 61 }]) assert.equal((await save(bad)).status, 400, JSON.stringify(bad));
  assert.equal((await save({ monthlyPrice: 10, annualPrice: 100, promoPercent: 0, branchMonthlyPrice: 5, branchAnnualPrice: 50 })).status, 200);
  await setDates({ planFreeUntil: inDays(-40), planPaidUntil: inDays(30), planPausedAt: null });
  let plan = await mine();
  assert.deepEqual([plan.branches, plan.offer.monthly.amount], [0, 10]);
  near(plan.endsAt, inDays(30));
  near(plan.withOneMore, inDays(20));

  const created = await api("POST", "/api/branches", { token: owner.token, body: { name: `Norte ${slug}`, address: "Av. Norte", phone: "0991234567", mapLatitude: -0.1, mapLongitude: -78.48 } });
  assert.equal(created.status, 201, created.text);
  const branch = created.json.branch.id;
  assert.equal((await mine()).branches, 0, "mientras GoEats la revisa no se cobra");
  assert.equal((await api("POST", `/api/restaurants/${branch}/approve`, { token: admin.token, body: {} })).status, 200);
  plan = await mine();
  assert.deepEqual([plan.branches, plan.offer.monthly.amount, plan.offer.annual.amount, plan.offer.branch.monthly.amount], [1, 15, 150, 5]);
  near(plan.endsAt, inDays(20));
  const row = (await all()).restaurants.find((r) => r.id === id);
  assert.equal(row.branches, 1);
  assert.equal((await api("GET", "/api/site/terms")).json.restaurantPlan.branch.monthly.regular, 5);

  // The price of before no longer pays for both
  assert.equal((await transfer({ plan: "MONTHLY", amount: 10 })).status, 409);
  assert.equal((await transfer({ plan: "MONTHLY", amount: 15 })).status, 201);

  // The owner closes it while the payment waits: what was paid for two lasts longer for one
  const door = (action, who = owner) => api("POST", `/api/branches/${branch}/${action}`, { token: who.token, body: {} });
  assert.equal((await door("open")).status, 409);
  const order = await db.order.create({ data: { restaurantId: branch, type: "TAKEOUT", status: "PREPARING", customerName: "Cliente", total: 5 } });
  assert.equal((await door("close")).status, 409, "con un pedido en curso no se cierra");
  await db.order.update({ where: { id: order.id }, data: { status: "CANCELLED" } });
  assert.equal((await door("close")).status, 200);
  assert.equal((await api("GET", `/api/restaurants/public/catalog/${created.json.branch.slug}`)).status, 404);
  near((await mine()).endsAt, inDays(30));
  assert.equal((await answer("approve")).status, 200);
  plan = await mine();
  const days = (new Date(plan.endsAt) - Date.now()) / DAY;
  assert.ok(days > 30 + 28 * 1.5 - 1 && days < 30 + 31 * 1.5 + 1, `${days} días`);
  assert.deepEqual([plan.payments[0].branches, plan.payments[0].amount], [1, 15]);

  // It opens again when the owner wants, but not when GoEats closed it
  assert.equal((await door("open")).status, 200);
  assert.equal((await mine()).branches, 1);
  assert.equal((await api("GET", `/api/restaurants/public/catalog/${created.json.branch.slug}`)).status, 200);
  assert.equal((await api("PUT", `/api/restaurants/${branch}`, { token: admin.token, body: { isActive: false } })).status, 200);
  assert.equal((await mine()).branches, 0);
  assert.equal((await door("open")).status, 409);
  assert.equal((await save()).status, 200);
});
