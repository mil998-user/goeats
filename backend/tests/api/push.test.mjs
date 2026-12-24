// Notices to the phone, against a fake Firebase on this machine (nothing leaves it). Start the API with
// FIREBASE_SERVICE_ACCOUNT=<file whose token_uri is http://127.0.0.1:PORT/token> FCM_API_URL=http://127.0.0.1:PORT
// and run with TEST_FCM_PORT=PORT.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { adminSession, api, catalogVariant, configError, login, newCustomer, newDriver, ownerSession, SLUG, TEST_PASSWORD } from "./helpers.mjs";

const PORT = Number(process.env.TEST_FCM_PORT || 0);
const missing = configError || (!PORT && "Falta TEST_FCM_PORT (Firebase de prueba).") || ((!process.env.TEST_OWNER_USER || !process.env.TEST_ADMIN_USER) && "Faltan las cuentas de prueba.");
const opts = { skip: missing };
const received = [];
const answers = new Map(); // push token → how Firebase answers it, one after another
let server, owner, admin, customer, driver, restaurant, variant;
let quantity = 20;

const newToken = (tag) => `prueba-${tag}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const ok = (res, status = 200) => {
  assert.equal(res.status, status, res.text.slice(0, 300));
  return res.json;
};
const until = async (check, ms = 12000) => {
  for (const end = Date.now() + ms; ; await new Promise((r) => setTimeout(r, 100))) {
    const value = await check();
    if (value || Date.now() > end) return value;
  }
};
const sentTo = (who, kind) => received.filter((m) => m.token === who.pushToken && (!kind || m.data.kind === kind));
const turnOn = async (who, tag) => {
  who.pushToken = newToken(tag);
  ok(await api("PUT", "/api/devices/push", { token: who.token, body: { pushToken: who.pushToken } }));
  return who;
};
const setStatus = async (id, status) => ok(await api("PUT", `/api/orders/${id}/status`, { token: owner.token, body: { status } }));
const place = async (type) => {
  const delivery = type === "DELIVERY" ? { deliveryAddress: "Calle Secreta 123", deliveryPhone: "0991112233", deliveryLat: restaurant.mapLatitude + 0.004, deliveryLng: restaurant.mapLongitude + 0.004, shippingToDriver: true } : { deliveryPhone: "0991112233" };
  const res = await api("POST", `/api/restaurants/public/catalog/${SLUG}/order`, {
    token: customer.token, body: { type, customerName: "Prueba avisos", paymentMethod: "CASH", items: [{ variantId: variant.id, quantity: ++quantity }], ...delivery },
  });
  return ok(res, 201).order;
};

before(async () => {
  if (missing) return;
  server = http.createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const send = (status, json) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(json));
    if (req.url === "/token") {
      const ok = new URLSearchParams(raw).get("assertion")?.split(".").length === 3;
      return ok ? send(200, { access_token: "llave-de-prueba", expires_in: 3600 }) : send(400, {});
    }
    if (req.headers.authorization !== "Bearer llave-de-prueba") return send(401, {});
    const { message } = JSON.parse(raw);
    received.push({ ...message, at: Date.now() });
    const answer = answers.get(message.token)?.shift();
    if (answer === "slow") return; // Never answers
    return answer ? send(answer.status, answer.json ?? {}) : send(200, { name: "projects/prueba/messages/1" });
  });
  await new Promise((resolve) => server.listen(PORT, "127.0.0.1", resolve));
  [owner, admin, customer, { restaurant, variant }] = await Promise.all([ownerSession(), adminSession(), newCustomer("push"), catalogVariant()]);
  driver = await newDriver(admin, "push");
  ok(await api("POST", "/api/delivery/recharge", { token: admin.token, body: { driverId: driver.user.id, amount: 50 } }));
  ok(await api("POST", "/api/delivery/location", { token: driver.token, body: { latitude: restaurant.mapLatitude, longitude: restaurant.mapLongitude } }));
  await Promise.all([turnOn(owner, "local"), turnOn(customer, "cliente"), turnOn(driver, "moto")]);
});
after(async () => {
  if (missing) return;
  for (const who of [owner, customer, driver]) if (who) await api("PUT", "/api/devices/push", { token: who.token, body: { pushToken: null } });
  server.closeAllConnections();
  server.close();
});

test("el aviso de prueba llega, y solo su dueño puede marcarlo como abierto", opts, async () => {
  const { id } = ok(await api("POST", "/api/devices/push/test", { token: customer.token }), 201);
  const message = await until(() => sentTo(customer, "test")[0]);
  assert.equal(message.data.id, String(id));
  assert.match(message.data.url, /^\//);
  assert.equal((await api("POST", `/api/push/${id}/opened`, { token: owner.token })).status, 404);
  ok(await api("POST", `/api/push/${id}/opened`, { token: customer.token }));
});

test("sin avisos activados no hay prueba, y una dirección rara se rechaza", opts, async () => {
  const other = await newCustomer("push2");
  assert.equal((await api("POST", "/api/devices/push/test", { token: other.token })).status, 409);
  for (const pushToken of [undefined, 7, "corto", "con espacios ".repeat(5), "a".repeat(600)]) {
    assert.equal((await api("PUT", "/api/devices/push", { token: other.token, body: { pushToken } })).status, 400);
  }
});

test("Firebase caído: reintenta a los 5 segundos sin frenar a los demás", opts, async () => {
  const [slow, dead] = [await turnOn(await newCustomer("lento"), "lento"), await turnOn(await newCustomer("muerto"), "muerto")];
  answers.set(slow.pushToken, [{ status: 503 }]);
  answers.set(dead.pushToken, [{ status: 404, json: { error: { details: [{ errorCode: "UNREGISTERED" }] } } }]);
  await Promise.all([slow, dead].map((who) => api("POST", "/api/devices/push/test", { token: who.token })));
  const [first, second] = await until(() => sentTo(slow).length >= 2 && sentTo(slow));
  assert.ok(second.at - first.at >= 4500, `reintentó a los ${second.at - first.at} ms`);
  assert.equal(sentTo(dead).length, 1, "un aparato que ya no existe no se reintenta");
  assert.equal((await api("POST", "/api/devices/push/test", { token: dead.token })).status, 409);
});

test("el teléfono que cambia de persona deja de avisar a la anterior, y al salir calla", opts, async () => {
  const [a, b] = [await turnOn(await newCustomer("cambio"), "cambio"), await newCustomer("cambio2")];
  ok(await api("PUT", "/api/devices/push", { token: b.token, body: { pushToken: a.pushToken } }));
  assert.equal((await api("POST", "/api/devices/push/test", { token: a.token })).status, 409);
  ok(await api("POST", "/api/devices/push/test", { token: b.token }), 201);
  ok(await api("POST", "/api/auth/logout", { token: b.token }));
  const again = await login(b.user.username, TEST_PASSWORD);
  assert.equal((await api("GET", "/api/devices", { token: again.token })).json.devices.some((d) => d.pushOn), false);
});

test("un domicilio completo avisa a cada uno en su momento y no revela datos", opts, async () => {
  const order = await place("DELIVERY");
  const about = (who, kind) => until(() => sentTo(who, kind).find((m) => (m.data.body + m.data.tag).includes(String(order.id))));
  assert.ok(await about(owner, "new-order"), "el local no supo del pedido");
  await setStatus(order.id, "PREPARING");
  assert.ok(await about(customer, "accepted"));
  await setStatus(order.id, "READY");
  assert.ok(await about(driver, "offer"), "el motorizado cercano no supo del pedido");
  ok(await api("POST", `/api/delivery/take/${order.id}`, { token: driver.token, body: { shippingToDriver: true } }));
  assert.ok(await about(customer, "driver"));
  ok(await api("POST", `/api/delivery/start/${order.id}`, { token: driver.token, body: {} }));
  assert.ok(await about(customer, "on-the-way"));
  ok(await api("POST", `/api/delivery/complete/${order.id}`, { token: driver.token, body: { pin: order.deliveryPin } }));
  assert.ok(await about(customer, "delivered"));

  const mine = received.filter((m) => [owner, customer, driver].some((who) => who.pushToken === m.token) && m.data.tag.includes(`:${order.id}:`));
  const keys = mine.map((m) => `${m.token}|${m.data.tag}`);
  assert.equal(new Set(keys).size, keys.length, "un aviso llegó repetido");
  for (const m of mine) assert.doesNotMatch(m.data.title + m.data.body, new RegExp(`Secreta|0991112233|${order.deliveryPin}`));
});

test("la tablet que sonaba calla cuando otro equipo responde el pedido", opts, async () => {
  const res = ok(await api("POST", "/api/auth/login", { body: { username: process.env.TEST_OWNER_USER, password: process.env.TEST_OWNER_PASSWORD, device: { app: "socios", platform: "android", label: "Tablet de prueba" } } }));
  const tablet = await turnOn({ token: res.token }, "tablet");
  const about = (who, kind, id) => until(() => sentTo(who, kind).find((m) => m.data.tag.includes(`:${id}:`)));
  const order = await place("TAKEOUT");
  const ringing = await about(tablet, "new-order", order.id);
  assert.equal(ringing.android.notification.channel_id, "nuevos");
  await setStatus(order.id, "PREPARING");
  const quiet = await about(tablet, "answered", order.id);
  assert.equal(quiet.data.tag, ringing.data.tag);
  assert.equal(quiet.android.notification.channel_id, "silencio");
  assert.equal(sentTo(owner, "answered").length, 0, "en la web no hace falta");
  await api("POST", "/api/auth/logout", { token: tablet.token });
});

test("cancelar avisa al cliente", opts, async () => {
  const order = await place("TAKEOUT");
  ok(await api("PUT", `/api/orders/${order.id}/status`, { token: owner.token, body: { status: "CANCELLED", cancelReason: "Sin ingredientes hoy" } }));
  const message = await until(() => sentTo(customer, "cancelled").find((m) => m.data.body.includes(String(order.id))));
  assert.ok(message);
  assert.doesNotMatch(message.data.body, /ingredientes/);
});

test("la reserva avisa al local y su respuesta al cliente", opts, async () => {
  const reservedAt = new Date(Date.now() + 3 * 864e5).toISOString();
  const { reservation } = ok(await api("POST", `/api/reservations/public/${SLUG}`, { token: customer.token, body: { people: 2, reservedAt } }), 201);
  assert.ok(await until(() => sentTo(owner, "reservation")[0]));
  ok(await api("PUT", `/api/reservations/${reservation.id}`, { token: owner.token, body: { status: "CONFIRMED" } }));
  assert.ok(await until(() => sentTo(customer, "reservation-confirmed")[0]));
});

test("el resumen de avisos es solo del administrador", opts, async () => {
  assert.equal((await api("GET", "/api/push/stats", { token: owner.token })).status, 403);
  const stats = ok(await api("GET", "/api/push/stats", { token: admin.token }));
  assert.ok(stats.ready && stats.sent > 0 && stats.failed > 0 && stats.devices.web > 0);
});
