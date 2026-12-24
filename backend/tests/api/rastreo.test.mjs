// The phone of the driver sends its position by itself, also with the screen off
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { adminSession, api, catalogVariant, configError, login, newCustomer, newDriver, ownerSession, SLUG, TEST_PASSWORD } from "./helpers.mjs";

const missing = configError || ((!process.env.TEST_OWNER_USER || !process.env.TEST_ADMIN_USER) && "Faltan las cuentas de prueba.");
const opts = { skip: missing };
let owner, driver, customer, restaurant, variant, key, order;
const ok = (res, status = 200) => {
  assert.equal(res.status, status, res.text.slice(0, 300));
  return res.json;
};
const track = (token, body) => api("POST", "/api/delivery/track", { token, body });
const mine = async () => ok(await api("GET", "/api/orders/customer/my-orders", { token: customer.token })).orders.find((o) => o.id === order.id);

before(async () => {
  if (missing) return;
  const admin = await adminSession();
  [owner, customer, driver, { restaurant, variant }] = await Promise.all([ownerSession(), newCustomer("rastreo"), newDriver(admin, "rastreo"), catalogVariant()]);
  ok(await api("POST", "/api/delivery/recharge", { token: admin.token, body: { driverId: driver.user.id, amount: 50 } }));
  ok(await api("POST", "/api/delivery/location", { token: driver.token, body: { latitude: restaurant.mapLatitude, longitude: restaurant.mapLongitude } }));
  const res = await api("POST", `/api/restaurants/public/catalog/${SLUG}/order`, {
    token: customer.token,
    body: { type: "DELIVERY", customerName: "Prueba rastreo", paymentMethod: "CASH", deliveryAddress: "Calle de prueba", deliveryPhone: "0991112233", deliveryLat: restaurant.mapLatitude + 0.004, deliveryLng: restaurant.mapLongitude + 0.004, shippingToDriver: true, items: [{ variantId: variant.id, quantity: 41 }] },
  });
  order = ok(res, 201).order;
  for (const status of ["PREPARING", "READY"]) ok(await api("PUT", `/api/orders/${order.id}/status`, { token: owner.token, body: { status } }));
});

test("sin un pedido en curso no hay llave: la ubicación no se comparte", opts, async () => {
  assert.equal((await api("POST", "/api/delivery/tracking", { token: driver.token })).status, 409);
  assert.equal((await api("POST", "/api/delivery/tracking", { token: customer.token })).status, 403);
});
test("con un pedido en curso, el cliente ve moverse la moto y cuándo fue la última señal", opts, async () => {
  ok(await api("POST", `/api/delivery/take/${order.id}`, { token: driver.token, body: { shippingToDriver: true } }));
  ({ key } = ok(await api("POST", "/api/delivery/tracking", { token: driver.token })));
  assert.deepEqual(ok(await track(key, { latitude: -3.99, longitude: -79.2, ageSeconds: 2 })), { success: true, active: true });
  const seen = await mine();
  assert.equal(seen.driverLat, -3.99);
  assert.ok(Date.now() - new Date(seen.driverSeenAt).getTime() < 10000);
  assert.equal(seen.deliveryDriver.lastLocationAt, undefined);
});
test("un punto de hace más de 30 segundos se descarta, y sin punto solo se pregunta si sigue", opts, async () => {
  assert.equal(ok(await track(key, { latitude: -3.5, longitude: -79.5, ageSeconds: 45 })).active, true);
  assert.equal(ok(await track(key, {})).active, true);
  assert.equal((await mine()).driverLat, -3.99);
  assert.equal((await track(key, { latitude: 200, longitude: 0, ageSeconds: 1 })).status, 400);
});
test("la llave solo sirve para la ubicación, y la sesión no sirve de llave", opts, async () => {
  assert.equal((await api("GET", "/api/delivery/active", { token: key })).status, 401);
  assert.equal((await track(driver.token, {})).status, 401);
  assert.equal((await track(undefined, {})).status, 401);
});
test("al entregar, el teléfono recibe la orden de apagarse", opts, async () => {
  ok(await api("POST", `/api/delivery/start/${order.id}`, { token: driver.token, body: {} }));
  ok(await api("POST", `/api/delivery/complete/${order.id}`, { token: driver.token, body: { pin: order.deliveryPin } }));
  assert.equal(ok(await track(key, { latitude: -3.7, longitude: -79.3, ageSeconds: 1 })).active, false);
  const seen = await mine();
  assert.equal(seen.driverLat, -3.99);
  assert.equal(seen.driverSeenAt, null);
});
test("al cerrar la sesión la llave deja de servir", opts, async () => {
  const again = await login(driver.user.username, TEST_PASSWORD);
  ok(await api("POST", "/api/auth/logout", { token: driver.token }));
  assert.equal((await track(key, {})).status, 401);
  assert.ok(again.token);
});
