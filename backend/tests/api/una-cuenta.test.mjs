// One account, two modes: the owner of a restaurant and the courier order food as customers with the same user.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { adminSession, api, API_URL, catalogVariant, configError, login, newCustomer, newDriver, ownerSession, SLUG, TEST_PASSWORD, testCedula } from "./helpers.mjs";

const { io } = createRequire(new URL("../../../frontend/package.json", import.meta.url))("socket.io-client");
const localDb = /@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL || "");
const opts = { skip: configError || ((!process.env.TEST_OWNER_USER || !process.env.TEST_ADMIN_USER) && "Faltan las cuentas de prueba.") || (!localDb && "Falta DATABASE_URL de una base de prueba en este equipo.") };
const ORDER = `/api/restaurants/public/catalog/${SLUG}/order`;
const RECEIPT = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const ok = (res, status = 200) => {
  assert.equal(res.status, status, res.text.slice(0, 300));
  return res.json;
};
let db, admin, host, guestOwner, courier, otherCourier, restaurant, variant, guestRestaurantId;
let quantity = 40; // Two equal orders in a row are rejected as duplicates

const place = (who, type = "TAKEOUT") =>
  api("POST", ORDER, {
    from: `10.9.${Math.floor(Math.random() * 250) + 1}.${Math.floor(Math.random() * 250) + 1}`,
    token: who.token,
    body: {
      type, customerName: who.user.name, paymentMethod: "CASH", deliveryPhone: "0991112233", items: [{ variantId: variant.id, quantity: ++quantity }],
      ...(type === "DELIVERY" ? { deliveryAddress: "Calle de prueba", deliveryLat: restaurant.mapLatitude + 0.004, deliveryLng: restaurant.mapLongitude + 0.004, shippingToDriver: true } : {}),
    },
  });
const setStatus = async (id, status) => ok(await api("PUT", `/api/orders/${id}/status`, { token: host.token, body: { status } }));
const myOrders = async (who) => ok(await api("GET", "/api/orders/customer/my-orders", { token: who.token })).orders.map((o) => o.id);
const atRestaurant = async (who) => {
  ok(await api("POST", "/api/delivery/recharge", { token: admin.token, body: { driverId: who.user.id, amount: 50 } }));
  ok(await api("POST", "/api/delivery/location", { token: who.token, body: { latitude: restaurant.mapLatitude, longitude: restaurant.mapLongitude } }));
};
const offers = async (who) => ok(await api("GET", "/api/delivery/available", { token: who.token })).orders.map((o) => o.id);

before(async () => {
  if (opts.skip) return;
  const { PrismaClient } = await import("@prisma/client");
  db = new PrismaClient();
  [host, admin, { restaurant, variant }] = await Promise.all([ownerSession(), adminSession(), catalogVariant()]);
  const slug = `doble-${Date.now()}`;
  await api("POST", "/api/auth/register-owner", { body: { username: slug, cedula: testCedula(), password: TEST_PASSWORD, name: "Dueño que pide", email: `${slug}@example.test`, restaurantName: `Local ${slug}`, slug, phone: "0991234567" } });
  guestRestaurantId = (await db.restaurant.findUnique({ where: { slug } })).id;
  assert.equal((await login(slug, TEST_PASSWORD).catch(() => null)), null, "sin aprobar todavía no entra");
  ok(await api("POST", `/api/restaurants/${guestRestaurantId}/approve`, { token: admin.token, body: {} }));
  guestOwner = await login(slug, TEST_PASSWORD);
  courier = await newDriver(admin, "doble");
  otherCourier = await newDriver(admin, "otro");
  await Promise.all([atRestaurant(courier), atRestaurant(otherCourier)]);
});
after(async () => {
  if (opts.skip) return;
  await db.restaurant.update({ where: { id: guestRestaurantId }, data: { isActive: false, planPausedAt: null } });
  await db.$disconnect();
});

test("el dueño y el motorizado piden, ven solo sus compras y pueden cancelar", opts, async () => {
  const bought = [];
  for (const who of [guestOwner, courier]) {
    const { order } = ok(await place(who), 201);
    assert.deepEqual(await myOrders(who), [order.id]);
    assert.equal(ok(await api("GET", "/api/orders/customer/stats", { token: who.token })).stats.totalOrders, 1);
    assert.equal((await api("POST", `/api/orders/customer/${bought[0] ?? order.id + 999999}/cancel`, { token: who.token, body: {} })).status, 404, "no toca el de otro");
    bought.push(order.id);
  }
  // What the owner buys is a sale of the other place, never of their own
  const own = ok(await api("GET", "/api/orders", { token: guestOwner.token })).orders;
  assert.ok(!own.some((o) => bought.includes(o.id)));
  for (const [i, who] of [guestOwner, courier].entries()) ok(await api("POST", `/api/orders/customer/${bought[i]}/cancel`, { token: who.token, body: {} }));
});

test("guardan ubicaciones y reservan como cualquier cliente", opts, async () => {
  for (const who of [guestOwner, courier]) {
    const saved = ok(await api("POST", "/api/orders/customer/addresses", { token: who.token, body: { label: "Casa", address: "Calle Uno y Dos", latitude: restaurant.mapLatitude, longitude: restaurant.mapLongitude } }), 201);
    assert.equal(saved.addresses.length, 1);
    ok(await api("GET", "/api/reservations/mine", { token: who.token }));
  }
});

test("el motorizado corrige sus datos en el perfil, pero no se queda sin cédula", opts, async () => {
  ok(await api("PUT", "/api/auth/profile", { token: courier.token, body: { name: "Motorizado Corregido", phone: "0991234568", cedula: courier.user.cedula } }));
  assert.equal((await api("PUT", "/api/auth/profile", { token: courier.token, body: { cedula: null } })).status, 400);
});

test("caja, mesero, cocina y administrador no tienen compras propias", opts, async () => {
  for (const role of ["CAJERO", "MOZO", "PRODUCCION"]) {
    const username = `${role.toLowerCase()}${Date.now()}`;
    ok(await api("POST", "/api/auth/register-staff", { token: guestOwner.token, body: { username, password: TEST_PASSWORD, name: `Personal ${role}`, role } }), 201);
    const staff = await login(username, TEST_PASSWORD);
    assert.equal((await api("GET", "/api/orders/customer/my-orders", { token: staff.token })).status, 403, role);
    assert.equal((await place(staff)).status, 403, role);
  }
  assert.equal((await place(admin)).status, 403);
});

test("el motorizado no ve, no toma ni recibe asignado su propio pedido; otro sí lo lleva", opts, async () => {
  const { order } = ok(await place(courier, "DELIVERY"), 201);
  await setStatus(order.id, "PREPARING");
  await setStatus(order.id, "READY");
  assert.ok(!(await offers(courier)).includes(order.id));
  assert.ok((await offers(otherCourier)).includes(order.id));
  const taken = await api("POST", `/api/delivery/take/${order.id}`, { token: courier.token, body: { shippingToDriver: true } });
  assert.equal(taken.status, 409, taken.text);
  assert.match(taken.json.message, /es tuyo/);
  const assigned = await api("POST", `/api/delivery/orders/${order.id}/assign`, { token: admin.token, body: { driverId: courier.user.id } });
  assert.equal(assigned.status, 409, assigned.text);

  // Follows it live as a customer, although their account is a courier's
  const socket = io(API_URL, { transports: ["websocket"], forceNew: true, reconnection: false, auth: { token: courier.token } });
  try {
    const heard = new Promise((resolve) => socket.on("order-status-updated", (data) => (data.orderId ?? data.id) === order.id && resolve(true)));
    await new Promise((resolve, reject) => socket.on("connect", resolve).on("connect_error", reject));
    socket.emit("join-order", order.id);
    await new Promise((r) => setTimeout(r, 400));
    ok(await api("POST", `/api/delivery/take/${order.id}`, { token: otherCourier.token, body: { shippingToDriver: true } }));
    assert.equal(await Promise.race([heard, new Promise((r) => setTimeout(() => r(false), 3000))]), true);
  } finally {
    socket.disconnect();
  }
  const before = ok(await api("GET", "/api/delivery/wallet", { token: courier.token })).walletBalance;
  ok(await api("POST", `/api/delivery/start/${order.id}`, { token: otherCourier.token, body: {} }));
  ok(await api("POST", `/api/delivery/complete/${order.id}`, { token: otherCourier.token, body: { pin: order.deliveryPin } }));
  assert.equal(ok(await api("GET", "/api/delivery/wallet", { token: courier.token })).walletBalance, before, "comprar no toca su saldo");
  assert.ok(!ok(await api("GET", "/api/delivery/history", { token: courier.token })).orders.some((o) => o.id === order.id));
  ok(await api("POST", `/api/ratings/orders/${order.id}`, { token: courier.token, body: { restaurantStars: 5, driverStars: 5 } }), 201);
});

test("el dueño puede pedir en su propio local, pero no calificarlo", opts, async () => {
  const { order } = ok(await place(host), 201);
  await db.order.update({ where: { id: order.id }, data: { status: "DELIVERED", paymentStatus: "PAID" } }); // Charging it at the register is not what is tested here
  const rated = await api("POST", `/api/ratings/orders/${order.id}`, { token: host.token, body: { restaurantStars: 5 } });
  assert.equal(rated.status, 403, rated.text);
  assert.notEqual(ok(await api("GET", "/api/ratings/pending", { token: host.token })).order?.id, order.id);
});

test("Plus es de la persona y no se mezcla con las recargas ni con la suscripción del local", opts, async () => {
  const plan = ok(await api("GET", "/api/saas/plans", { token: admin.token })).plans.find((p) => p.type === "PLUS_SUBSCRIPTION");
  const recharge = ok(await api("GET", "/api/saas/plans", { token: admin.token })).plans.find((p) => p.type === "RECHARGE");
  const buy = (who, type, planName) => api("POST", "/api/saas/purchase", { token: who.token, body: { type, planName, paymentMethod: "TRANSFER", paymentReceipt: RECEIPT } });
  assert.equal((await buy(guestOwner, "RECHARGE", recharge.name)).status, 403);
  ok(await buy(courier, "RECHARGE", recharge.name), 201);
  for (const who of [guestOwner, courier]) ok(await buy(who, "PLUS_SUBSCRIPTION", plan.name), 201);
  const list = async (type) => ok(await api("GET", `/api/saas/my?type=${type}`, { token: courier.token })).orders;
  assert.deepEqual((await list("RECHARGE")).map((o) => o.type), ["RECHARGE"]);
  const [mine] = await list("PLUS_SUBSCRIPTION");
  ok(await api("POST", `/api/saas/orders/${mine.id}/approve`, { token: admin.token, body: {} }));
  assert.equal(ok(await api("GET", "/api/auth/profile", { token: courier.token })).user.isPlus, true);
  const found = ok(await api("GET", `/api/saas/customers?q=${courier.user.username}`, { token: admin.token })).customers;
  assert.deepEqual(found.map((c) => [c.role, c.isPlus]), [["MOTORIZADO", true]], "el administrador encuentra a quien tiene Plus");
  const everyone = ok(await api("GET", "/api/saas/customers", { token: admin.token })).customers;
  assert.ok(everyone.every((c) => c.role === "CUSTOMER" || c.isPlus), "sin buscar, solo clientes y quienes tienen Plus");
  assert.notEqual((await api("DELETE", `/api/saas/customers/${courier.user.id}`, { token: admin.token })).status, 200, "desde Clientes no se borra a un motorizado");
});

test("con el local suspendido por falta de pago, el dueño no trabaja pero sí pide comida", opts, async () => {
  await db.restaurant.update({ where: { id: guestRestaurantId }, data: { planPausedAt: new Date() } });
  assert.equal((await api("GET", "/api/orders", { token: guestOwner.token })).status, 402);
  const { order } = ok(await place(guestOwner), 201);
  assert.ok((await myOrders(guestOwner)).includes(order.id));
  ok(await api("GET", "/api/ratings/pending", { token: guestOwner.token }));
  ok(await api("GET", "/api/reservations/mine", { token: guestOwner.token }));
  ok(await api("GET", "/api/saas/my?type=PLUS_SUBSCRIPTION", { token: guestOwner.token }));
  ok(await api("GET", "/api/saas/plans", { token: guestOwner.token }));
});

test("el cliente sigue siendo solo cliente", opts, async () => {
  const customer = await newCustomer("solo");
  for (const path of ["/api/orders", "/api/delivery/available", "/api/delivery/wallet", "/api/restaurant-plan/mine"]) {
    assert.equal((await api("GET", path, { token: customer.token })).status, 403, path);
  }
  ok(await place(customer), 201);
});
