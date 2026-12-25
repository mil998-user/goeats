// Dishes on promotion: one price for everyone and a better one for Plus, and the minimum of each restaurant
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { adminSession, api, configError, login, newCustomer, ownerSession, SLUG, testCedula, TEST_PASSWORD } from "./helpers.mjs";

const opts = { skip: configError };
const inDays = (days) => new Date(Date.now() + days * 86400000).toISOString();
let owner, admin, customer, category, dish, variant;

const catalogPrice = async (token) => {
  const res = await api("GET", `/api/restaurants/public/catalog/${SLUG}`, { token });
  return res.json.menuCategories.flatMap((c) => c.items).flatMap((i) => i.variants).find((v) => v.id === variant.id);
};
const setPromo = (body) => api("PUT", `/api/menu/variants/${variant.id}`, { token: owner.token, body });
const setPlus = (on) => api("POST", `/api/saas/customers/${customer.user.id}/toggle-plus`, { token: admin.token, body: { isPlus: on } });
const order = (token, quantity = 1, expectedTotal) =>
  api("POST", `/api/restaurants/public/catalog/${SLUG}/order`, {
    token,
    body: { type: "TAKEOUT", paymentMethodString: "CASH", customerName: "Cliente Promo", deliveryPhone: "0991234567", items: [{ variantId: variant.id, quantity }], ...(expectedTotal ? { expectedTotal } : {}) },
  });

before(async () => {
  if (opts.skip) return;
  [owner, admin] = [await ownerSession(), await adminSession()];
  customer = await newCustomer("promo");
  category = (await api("GET", "/api/menu/categories", { token: owner.token })).json.categories[0];
  dish = (await api("POST", "/api/menu/items", { token: owner.token, body: { name: "Plato de promoción", categoryId: category.id } })).json.menuItem;
  variant = (await api("POST", "/api/menu/variants", { token: owner.token, body: { menuItemId: dish.id, name: "Unidad", price: 8 } })).json.variant;
});
after(async () => {
  if (opts.skip) return;
  await api("PUT", `/api/menu/items/${dish.id}`, { token: owner.token, body: { isActive: false } });
});

test("la promoción pide un precio Plus menor que el de todos", opts, async () => {
  for (const plusPromoPrice of [undefined, 6, 7]) {
    const res = await setPromo({ promoPrice: 6, plusPromoPrice, promoEndsAt: inDays(5) });
    assert.equal(res.status, 400);
    assert.match(res.json.message, /Plus/);
  }
  assert.equal((await setPromo({ promoPrice: 6, plusPromoPrice: 5, promoEndsAt: inDays(5) })).status, 200);
});

test("cada cliente ve y paga su precio, y al terminar el Plus vuelve el de todos", opts, async () => {
  const guest = await catalogPrice();
  assert.deepEqual([guest.price, guest.regularPrice, guest.plusPrice, guest.forPlus], [6, 8, 5, false]);
  assert.equal((await catalogPrice("no-es-una-sesion")).price, 6);
  assert.ok(!("plusPromoPrice" in guest));

  const normal = await order(customer.token);
  assert.equal(normal.status, 201, normal.text);
  assert.equal(normal.json.order.total, 6);

  assert.equal((await setPlus(true)).status, 200);
  const plus = await catalogPrice(customer.token);
  assert.deepEqual([plus.price, plus.plusPrice, plus.forPlus], [5, null, true]);

  // The Plus ends while they were buying: they are told before paying more
  await setPlus(false);
  const surprise = await order(customer.token, 2, 10);
  assert.equal(surprise.status, 409, surprise.text);
  assert.equal(surprise.json.priceChanged, true);
});

test("en caja, la cédula de un cliente Plus baja solo los platos en promoción", opts, async () => {
  const catalog = await api("GET", `/api/restaurants/public/catalog/${SLUG}`);
  const other = catalog.json.menuCategories.flatMap((c) => c.items).flatMap((i) => i.variants).find((v) => v.id !== variant.id && !v.regularPrice);
  const created = await api("POST", "/api/orders", {
    token: owner.token,
    body: { type: "TAKEOUT", customerName: "Caja Plus", items: [{ variantId: variant.id, quantity: 2 }, { variantId: other.id, quantity: 1 }] },
  });
  assert.equal(created.status, 201, created.text);
  const id = created.json.order.id;
  const before = created.json.order.total;
  const cedula = testCedula();
  const username = `tplus${Date.now()}`;
  const member = await api("POST", "/api/auth/register-customer", { body: { username, name: "Cliente Plus Caja", email: `${username}@example.test`, password: TEST_PASSWORD, cedula, phone: "0991234567" } });
  const apply = (value) => api("POST", `/api/orders/${id}/plus`, { token: owner.token, body: { cedula: value } });

  assert.equal((await apply("123")).status, 400);
  assert.equal((await apply(cedula)).status, 404); // Not Plus yet
  await api("POST", `/api/saas/customers/${member.json.user.id}/toggle-plus`, { token: admin.token, body: { isPlus: true } });
  const done = await apply(cedula);
  assert.equal(done.status, 200, done.text);
  assert.equal(done.json.saved, 2);
  assert.equal(done.json.total, Math.round((before - 2) * 100) / 100);
  assert.equal((await apply(cedula)).json.saved, 0); // Twice discounts once
  assert.equal((await api("POST", `/api/orders/${id}/plus`, { token: customer.token, body: { cedula } })).status, 403);
  await api("POST", `/api/orders/${id}/cancel`, { token: owner.token, body: { reason: "Prueba" } });
});

test("un local nuevo sale en la lista cuando tiene su primera promoción y ya no se quita", opts, async () => {
  const slug = `promo-${Date.now()}`;
  const registered = await api("POST", "/api/auth/register-owner", {
    body: { username: slug, cedula: testCedula(), password: TEST_PASSWORD, name: "Dueño Promo", email: `${slug}@example.test`, restaurantName: `Local ${slug}`, slug, phone: "0991234567" },
  });
  assert.equal(registered.status, 201, registered.text);
  const all = (await api("GET", "/api/restaurants", { token: admin.token })).json.restaurants;
  const restaurant = all.find((r) => r.slug === slug);
  assert.equal((await api("POST", `/api/restaurants/${restaurant.id}/approve`, { token: admin.token, body: { status: "APPROVED" } })).status, 200);
  const listed = async () => (await api("GET", "/api/restaurants/public/list")).json.restaurants.some((r) => r.slug === slug);
  assert.equal(await listed(), false);
  assert.equal((await api("GET", `/api/restaurants/public/catalog/${slug}`)).status, 200); // Its own link works

  const own = await login(slug, TEST_PASSWORD);
  const mine = async () => (await api("GET", "/api/promotions/mine", { token: own.token })).json;
  assert.deepEqual([(await mine()).active, (await mine()).hidden, (await mine()).noPoint], [0, true, true]);
  const cat = (await api("POST", "/api/menu/categories", { token: own.token, body: { name: "Carta" } })).json.category;
  const item = (await api("POST", "/api/menu/items", { token: own.token, body: { name: "Plato", categoryId: cat.id } })).json.menuItem;
  const created = await api("POST", "/api/menu/variants", { token: own.token, body: { menuItemId: item.id, name: "Unidad", price: 5, promoPrice: 4, plusPromoPrice: 3.5, promoEndsAt: inDays(2) } });
  assert.equal(created.status, 201, created.text);
  const status = await mine();
  assert.deepEqual([status.active, status.hidden, !!status.dropsAt], [1, false, true]);
  assert.equal(await listed(), true);

  await api("PUT", `/api/menu/variants/${created.json.variant.id}`, { token: own.token, body: { promoPrice: null, plusPromoPrice: null, promoEndsAt: null } });
  assert.equal(await listed(), true);
  assert.equal((await mine()).active, 0);
  const review = (await api("GET", "/api/promotions", { token: admin.token })).json;
  assert.equal(review.restaurants.find((r) => r.id === restaurant.id).active, 0);
  await api("POST", `/api/restaurants/${restaurant.id}/reject`, { token: admin.token, body: { reason: "Prueba" } });
});

test("solo el administrador cambia el mínimo", opts, async () => {
  const set = (token, minPromoDishes) => api("PUT", "/api/promotions/settings", { token, body: { minPromoDishes } });
  assert.equal((await set(owner.token, 2)).status, 403);
  for (const bad of [0, 1.5, 21, "x"]) assert.equal((await set(admin.token, bad)).status, 400);
  assert.equal((await set(admin.token, 1)).status, 200);
});
