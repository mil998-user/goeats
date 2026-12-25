// What the public pages show without an account: dishes on promotion, Plus plans and courier rates
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { adminSession, api, configError, ownerSession, SLUG } from "./helpers.mjs";

const opts = { skip: configError };
const inDays = (days) => new Date(Date.now() + days * 86400000).toISOString();
let owner, dish, variant;
const promos = async () => (await api("GET", "/api/site/promos")).json.dishes;

before(async () => {
  if (opts.skip) return;
  owner = await ownerSession();
  const category = (await api("GET", "/api/menu/categories", { token: owner.token })).json.categories[0];
  dish = (await api("POST", "/api/menu/items", { token: owner.token, body: { name: "Plato de portada", categoryId: category.id } })).json.menuItem;
  variant = (await api("POST", "/api/menu/variants", { token: owner.token, body: { menuItemId: dish.id, name: "Unidad", price: 10 } })).json.variant;
});
after(async () => {
  if (opts.skip) return;
  await api("PUT", `/api/menu/items/${dish.id}`, { token: owner.token, body: { isActive: false } });
});

test("la portada muestra un plato en promoción con sus tres precios, y lo quita al terminar", opts, async () => {
  assert.ok(!(await promos()).some((d) => d.id === dish.id));

  // The biggest discount of the menu goes first, so it is always among the ones shown
  const saved = await api("PUT", `/api/menu/variants/${variant.id}`, { token: owner.token, body: { promoPrice: 1, plusPromoPrice: 0.5, promoEndsAt: inDays(5) } });
  assert.equal(saved.status, 200, saved.text);
  const shown = (await promos()).find((d) => d.id === dish.id);
  assert.deepEqual([shown.name, shown.price, shown.regularPrice, shown.plusPrice, shown.restaurant.slug], ["Plato de portada", 1, 10, 0.5, SLUG]);
  // It has no photo of its own: the one of its restaurant goes in its place
  const place = (await api("GET", "/api/restaurants/public/list")).json.restaurants.find((r) => r.slug === SLUG);
  assert.ok(place.coverImage);
  assert.equal(shown.image, place.coverImage);

  await api("PUT", `/api/menu/items/${dish.id}`, { token: owner.token, body: { isActive: false } });
  assert.ok(!(await promos()).some((d) => d.id === dish.id));
});

test("los planes Plus y las tarifas se ven sin cuenta, y nada más", opts, async () => {
  const res = await api("GET", "/api/site/terms");
  assert.equal(res.status, 200, res.text);
  assert.ok(res.json.plans.length > 0);
  assert.deepEqual(Object.keys(res.json.plans[0]).sort(), ["amount", "description", "discount", "id", "name", "period", "type"]);
  assert.ok(res.json.plans.every((p) => p.type === "PLUS_SUBSCRIPTION" && p.amount > 0));
  assert.deepEqual(Object.keys(res.json.courier).sort(), ["basePrice", "costPerOrder", "freeOrders", "maxOrders", "plusDriverBonus", "pricePerKm"]);
  assert.ok(res.json.minPromoDishes >= 1);

  const admin = await adminSession();
  const real = (await api("GET", "/api/saas/plans", { token: admin.token })).json.plans.filter((p) => p.type === "PLUS_SUBSCRIPTION");
  assert.deepEqual(res.json.plans.map((p) => p.amount), real.map((p) => p.amount));
});

test("la lista dice dónde está cada local y hasta cuántos km se entrega", opts, async () => {
  const res = await api("GET", "/api/restaurants/public/list");
  assert.ok(res.json.maxDeliveryKm > 0);
  const mine = res.json.restaurants.find((r) => r.slug === SLUG);
  assert.equal(typeof mine.mapLatitude, "number");
  assert.equal(typeof mine.mapLongitude, "number");
  // The kept answer says the same
  assert.equal((await api("GET", "/api/restaurants/public/list")).json.maxDeliveryKm, res.json.maxDeliveryKm);
});

test("los platos en promoción se pueden pedir solo de los locales cercanos", opts, async () => {
  const list = (await api("GET", "/api/restaurants/public/list")).json.restaurants;
  const mine = list.find((r) => r.slug === SLUG).id;
  await api("PUT", `/api/menu/items/${dish.id}`, { token: owner.token, body: { isActive: true } });
  await api("PUT", `/api/menu/variants/${variant.id}`, { token: owner.token, body: { promoPrice: 1, plusPromoPrice: 0.5, promoEndsAt: inDays(5) } });
  const of = async (ids) => (await api("GET", `/api/site/promos?locales=${ids}`)).json.dishes;
  const near = await of(mine);
  assert.ok(near.some((d) => d.id === dish.id));
  assert.ok(near.every((d) => d.restaurant.id === mine));
  assert.ok(!(await of(999999999)).length);
  assert.ok((await promos()).some((d) => d.id === dish.id)); // Without the filter it is still for everybody
  assert.equal((await api("GET", "/api/site/promos?locales=abc")).status, 400);
});
