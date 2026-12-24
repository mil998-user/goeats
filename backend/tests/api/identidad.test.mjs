// One person, one account: with an Ecuadorian ID or a passport. Whoever wants to work uses the same account.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { adminSession, api, API_URL, configError, login, newCustomer, newDriver, testCedula, TEST_PASSWORD } from "./helpers.mjs";

const { io } = createRequire(new URL("../../../frontend/package.json", import.meta.url))("socket.io-client");
const localDb = /@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL || "");
const opts = { skip: configError || (!process.env.TEST_ADMIN_USER && "Falta la cuenta del administrador.") || (!localDb && "Falta DATABASE_URL de una base de prueba en este equipo.") };
const ok = (res, status = 200) => {
  assert.equal(res.status, status, res.text.slice(0, 300));
  return res.json;
};
const from = () => `10.8.${Math.floor(Math.random() * 250) + 1}.${Math.floor(Math.random() * 250) + 1}`;
let n = 0;
const person = (extra) => {
  const username = `id${Date.now()}${++n}`;
  return { username, password: TEST_PASSWORD, name: "Persona Prueba", email: `${username}@example.test`, phone: "0991234567", ...extra };
};
const register = (kind, extra) => api("POST", `/api/auth/register-${kind}`, { body: person(extra) });
const place = () => {
  const slug = `id-${Date.now()}-${++n}`;
  return { restaurantName: `Local ${slug}`, slug, address: "Calle de prueba 1", phone: "0991234567" };
};
const passport = () => `T${Date.now()}${++n}`.slice(0, 15);
const status = async (who) => ok(await api("GET", "/api/auth/account-status", { token: who.token }));
let db, admin;

before(async () => {
  if (opts.skip) return;
  const { PrismaClient } = await import("@prisma/client");
  db = new PrismaClient();
  admin = await adminSession();
});
after(async () => {
  if (opts.skip) return;
  await db.restaurant.updateMany({ where: { slug: { startsWith: "id-" } }, data: { isActive: false } });
  await db.$disconnect();
});

test("nadie se registra sin identificación, y el RUC no sirve para tener otra cuenta", opts, async () => {
  const cedula = testCedula();
  for (const [kind, extra] of [["customer", {}], ["driver", {}], ["owner", place()]]) {
    assert.equal((await register(kind, extra)).status, 400, kind);
    assert.equal((await register(kind, { ...extra, cedula: `${cedula}001` })).status, 400, kind);
  }
  ok(await register("customer", { cedula }), 201);
  for (const [kind, extra] of [["customer", {}], ["driver", {}], ["owner", place()]]) {
    const again = await register(kind, { ...extra, cedula });
    assert.deepEqual([again.status, again.json.code], [409, "IDENTITY_TAKEN"], kind);
  }
});

test("quien viene de otro país usa su pasaporte, una sola vez", opts, async () => {
  const number = passport();
  const made = ok(await register("customer", { passport: number.toLowerCase(), passportCountry: "co" }), 201);
  assert.deepEqual([made.user.passport, made.user.cedula], [`CO:${number}`, null]);
  assert.equal((await register("driver", { passport: ` ${number.slice(0, 4)}-${number.slice(4)}`, passportCountry: "CO" })).json.code, "IDENTITY_TAKEN");
  ok(await register("customer", { passport: number, passportCountry: "PE" }), 201); // Another country, another person
  assert.equal((await register("customer", { passport: passport(), passportCountry: "EC" })).status, 400);
});

test("la revisión previa solo dice si está libre", opts, async () => {
  const cedula = testCedula();
  ok(await api("POST", "/api/auth/check-identity", { from: from(), body: { cedula } }));
  const { user } = ok(await register("customer", { cedula }), 201);
  const taken = await api("POST", "/api/auth/check-identity", { from: from(), body: { cedula } });
  assert.equal(taken.json.code, "IDENTITY_TAKEN");
  assert.ok(!taken.text.includes(user.username) && !taken.text.includes(user.name));
});

test("dos registros a la vez con la misma cédula: solo uno entra", opts, async () => {
  const cedula = testCedula();
  const all = await Promise.all([1, 2, 3, 4].map(() => register("customer", { cedula })));
  assert.deepEqual(all.map((r) => r.status).sort(), [201, 409, 409, 409]);
});

test("la cédula no se cambia ni se borra desde el perfil; el RUC es para las facturas", opts, async () => {
  const { token, user } = await newCustomer("fija");
  const save = (body) => api("PUT", "/api/auth/profile", { token, body });
  for (const cedula of [testCedula(), null, ""]) assert.equal((await save({ cedula })).status, 400);
  ok(await save({ cedula: user.cedula, name: "Nombre Nuevo" }));
  assert.equal((await save({ billingRuc: "123" })).status, 400);
  assert.equal(ok(await save({ billingRuc: `${user.cedula}001` })).user.billingRuc, `${user.cedula}001`);
  assert.equal(ok(await save({ billingRuc: "" })).user.billingRuc, null);
});

test("una cuenta suspendida mantiene ocupada su cédula", opts, async () => {
  const { user } = await newCustomer("susp");
  await db.user.update({ where: { id: user.id }, data: { isActive: false } });
  assert.equal((await register("customer", { cedula: user.cedula })).status, 409);
});

test("una cuenta antigua tiene 15 días; después completa la cédula para seguir", opts, async () => {
  const old = await newCustomer("vieja");
  const ruc = `${old.user.cedula}001`;
  await db.user.update({ where: { id: old.user.id }, data: { cedula: ruc } });
  assert.equal((await register("customer", { cedula: old.user.cedula })).status, 409, "el RUC guardado también cuenta como suyo");

  const first = (await status(old)).identity;
  assert.deepEqual([first.needed, first.blocked], [true, false]);
  assert.ok(Math.abs(new Date(first.dueAt) - Date.now() - 15 * 86400000) < 60000);
  assert.equal((await status(old)).identity.dueAt, first.dueAt, "el plazo no se reinicia");
  const plans = () => api("GET", "/api/saas/plans", { token: old.token });
  ok(await plans());

  await db.user.update({ where: { id: old.user.id }, data: { identityDueAt: new Date(Date.now() - 1000) } });
  assert.equal((await plans()).json.code, "IDENTITY_REQUIRED");
  assert.equal((await status(old)).identity.blocked, true);
  const done = ok(await api("POST", "/api/auth/identity", { from: from(), token: old.token, body: { cedula: old.user.cedula } }));
  assert.deepEqual([done.cedula, done.billingRuc], [old.user.cedula, ruc]);
  ok(await plans());
  assert.equal((await api("POST", "/api/auth/identity", { from: from(), token: old.token, body: { cedula: testCedula() } })).status, 409, "solo una vez");
});

test("cédula repetida: el administrador junta las dos cuentas o pide otra", opts, async () => {
  const customer = await newCustomer("doble");
  await db.user.update({ where: { id: customer.user.id }, data: { isPlus: true } });
  const courier = await newDriver(admin, "sinid");
  const clean = courier.user.cedula;
  await db.user.update({ where: { id: courier.user.id }, data: { cedula: null, identityDueAt: new Date(Date.now() - 1000) } });
  const claim = () => api("POST", "/api/auth/identity", { from: from(), token: courier.token, body: { cedula: customer.user.cedula } });
  const resolve = (samePerson, token = admin.token) => api("POST", `/api/saas/customers/${courier.user.id}/identity-issue`, { token, body: { samePerson } });

  ok(await claim(), 202);
  assert.deepEqual([(await status(courier)).identity.inReview, (await status(courier)).identity.blocked], [true, false], "mientras se revisa sigue trabajando");
  const listed = ok(await api("GET", "/api/saas/customers?identity=1", { token: admin.token })).customers.find((c) => c.id === courier.user.id);
  assert.equal(listed.identityHolder.id, customer.user.id);
  assert.equal((await resolve(true, courier.token)).status, 403);

  ok(await resolve(false));
  assert.equal((await status(courier)).identity.inReview, false);
  ok(await claim(), 202);
  ok(await resolve(true));
  const [kept, closed] = await Promise.all([courier, customer].map((c) => db.user.findUnique({ where: { id: c.user.id } })));
  assert.deepEqual([kept.cedula, kept.isPlus, kept.isActive], [customer.user.cedula, true, true]);
  assert.deepEqual([closed.cedula, closed.isPlus, closed.isActive], [null, false, false]);
  assert.equal((await api("GET", "/api/auth/profile", { token: customer.token })).status, 401);

  const fix = (body) => api("PUT", `/api/saas/customers/${courier.user.id}/identity`, { token: admin.token, body });
  assert.equal((await fix({ cedula: clean })).status, 400, "falta el motivo");
  ok(await fix({ cedula: clean, reason: "La escribió mal" }));
  const log = await db.identityChange.findFirst({ where: { userId: courier.user.id }, orderBy: { id: "desc" } });
  assert.deepEqual([log.before, log.after, log.byUserId], [customer.user.cedula, clean, admin.user.id]);
  assert.equal((await api("PUT", `/api/saas/customers/${courier.user.id}/identity`, { token: courier.token, body: { cedula: testCedula(), reason: "Yo mismo" } })).status, 403);
});

test("el cliente pasa a motorizado con su misma cuenta y conserva todo", opts, async () => {
  const who = await newCustomer("amoto");
  const socket = io(API_URL, { auth: { token: who.token }, transports: ["websocket"] });
  await new Promise((done) => socket.on("connect", done));
  const told = new Promise((done, stop) => { socket.on("account-changed", done); setTimeout(() => stop(new Error("sin aviso")), 5000).unref(); });
  const ask = (body) => api("POST", "/api/auth/become-driver", { token: who.token, body });
  const decide = (body) => api("POST", `/api/delivery/drivers/${who.user.id}/toggle-active`, { token: admin.token, body });
  assert.equal((await ask({ vehicleType: "MOTO", vehiclePlate: "" })).status, 400);
  ok(await ask({ vehicleType: "MOTO", vehiclePlate: "abc-1234" }), 201);
  assert.equal((await ask({ vehicleType: "BICI" })).status, 409);
  assert.equal((await api("POST", "/api/auth/become-owner", { token: who.token, body: place() })).status, 409);
  assert.equal((await status(who)).role, "CUSTOMER");
  assert.equal((await api("GET", "/api/delivery/available", { token: who.token })).status, 403, "todavía no reparte");
  const row = ok(await api("GET", "/api/delivery/drivers", { token: admin.token })).drivers.find((d) => d.id === who.user.id);
  assert.deepEqual([row.applying, row.isActive], [true, false]);

  assert.equal((await decide({ isActive: false })).status, 400, "falta el motivo");
  ok(await decide({ isActive: false, reason: "Falta la matrícula" }));
  assert.deepEqual((await status(who)).request, { kind: "driver", name: null, status: "REJECTED", note: "Falta la matrícula" });
  ok(await ask({ vehicleType: "MOTO", vehiclePlate: "ABC-1234" }), 201);
  ok(await decide({ isActive: true }));
  await told;
  socket.close();
  assert.deepEqual([(await status(who)).role, (await status(who)).request], ["MOTORIZADO", null]);
  ok(await api("GET", "/api/orders/customer/my-orders", { token: who.token }));
  assert.equal((await login(who.user.username, TEST_PASSWORD)).user.id, who.user.id);
});

test("el cliente abre su restaurante con su misma cuenta", opts, async () => {
  const who = await newCustomer("adueno");
  const ask = (body) => api("POST", "/api/auth/become-owner", { from: from(), token: who.token, body });
  const first = place();
  ok(await ask(first), 201);
  assert.equal((await ask(place())).status, 409);
  const id = (await db.restaurant.findUnique({ where: { slug: first.slug } })).id;
  const row = ok(await api("GET", "/api/restaurants", { token: admin.token })).restaurants.find((r) => r.id === id);
  assert.equal(row.applicant.id, who.user.id);
  ok(await api("GET", "/api/orders/customer/my-orders", { token: who.token })); // Goes on ordering while waiting

  ok(await api("POST", `/api/restaurants/${id}/reject`, { token: admin.token, body: { reason: "Faltan datos del local" } }));
  assert.deepEqual([(await status(who)).request.status, (await status(who)).request.note], ["REJECTED", "Faltan datos del local"]);
  const second = place();
  ok(await ask(second), 201);
  const secondId = (await db.restaurant.findUnique({ where: { slug: second.slug } })).id;
  ok(await api("POST", `/api/restaurants/${secondId}/approve`, { token: admin.token, body: {} }));
  const now = await status(who);
  assert.deepEqual([now.role, now.restaurantId, now.restaurantSlug, now.request], ["RESTAURANT_OWNER", secondId, second.slug, null]);
  ok(await api("GET", "/api/promotions/mine", { token: who.token }));
  assert.equal((await ask(place())).status, 409, "ya trabaja");
});
