// Combos: what they always bring, days and hours, the places that sell them, and drinks for adults
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { adminSession, api, configError, login, newCustomer, testCedula, TEST_PASSWORD } from "./helpers.mjs";

const opts = { skip: configError };
const stamp = Date.now();
let admin, owner, customer, central, branch, category, papas, popcorn, combo, beer, dorime, list;

const ok = (res, status = 200) => {
  assert.equal(res.status, status, res.text);
  return res.json;
};
const at = (id, method, path, body) => api(method, `/api${path}`, { token: owner.token, restaurantId: id, body });
const mine = (method, path, body) => at(central, method, path, body);
const newDish = async (name, price, more) => {
  const item = ok(await mine("POST", "/menu/items", { name, categoryId: category }), 201).menuItem.id;
  const variant = ok(await mine("POST", "/menu/variants", { menuItemId: item, name: "Unidad", price, ...more }), 201).variant.id;
  return { item, variant };
};
const change = (dish, body) => mine("PUT", `/menu/items/${dish.item}`, body);
const catalog = async (slug = `combo-${stamp}`) => ok(await api("GET", `/api/restaurants/public/catalog/${slug}`));
const find = async (name, slug) => (await catalog(slug)).menuCategories.flatMap((c) => c.items).find((i) => i.name === name);
const parts = (dish) => JSON.parse(dish.variants[0].options).includes;
let turn = 0;
const sell = (id, variantId, quantity = 1, choices) => at(id, "POST", "/orders", { type: "TAKEOUT", customerName: `Combo ${++turn} ${stamp}`, items: [{ variantId, quantity, choices }] });
const web = (variantId, more = {}) => api("POST", `/api/restaurants/public/catalog/combo-${stamp}/order`, { from: "10.77.0.2", token: customer.token, body: { type: "TAKEOUT", customerName: `Ana ${++turn}`, deliveryPhone: "0991112233", paymentMethod: "CASH", items: [{ variantId, quantity: 1 }], ...more } });

before(async () => {
  if (opts.skip) return;
  admin = await adminSession();
  const username = `combo${stamp}`;
  ok(await api("POST", "/api/auth/register-owner", { body: { username, password: TEST_PASSWORD, name: "Dueño Combo", email: `${username}@example.test`, phone: "0991234567", cedula: testCedula(), restaurantName: `Combos ${stamp}`, slug: `combo-${stamp}`, address: "Calle Uno" } }), 201);
  central = ok(await api("GET", "/api/restaurants", { token: admin.token })).restaurants.find((r) => r.slug === `combo-${stamp}`).id;
  ok(await api("POST", `/api/restaurants/${central}/approve`, { token: admin.token, body: {} }));
  owner = await login(username, TEST_PASSWORD);
  customer = await newCustomer("combo");
  category = ok(await mine("POST", "/menu/categories", { name: "Todo" }), 201).category.id;
  papas = await newDish("Papas", 2.5);
  popcorn = await newDish("Popcorn", 3.75, { stockLimit: 3 });
  beer = await newDish("Cerveza", 2.5);
  combo = await newDish("Festín", 38.65);
  list = ok(await mine("POST", "/menu/lists", { name: "Variedades" }), 201).list.id;
  dorime = ok(await mine("POST", `/menu/lists/${list}/choices`, { name: "Dorime" }), 201).id;
  ok(await change(combo, { includes: [{ portion: popcorn.variant, quantity: 1 }, { portion: papas.variant, quantity: 2 }, { choice: dorime, quantity: 5 }] }));
  branch = ok(await api("POST", "/api/branches", { token: owner.token, body: { name: `Combos Norte ${stamp}`, address: "Av. Norte", phone: "0991234567", mapLatitude: -0.1, mapLongitude: -78.48 } }), 201).branch;
  ok(await api("POST", `/api/restaurants/${branch.id}/approve`, { token: admin.token, body: {} }));
});

test("el combo dice lo que trae, y el pedido lo guarda para cocina", opts, async () => {
  assert.deepEqual(parts(await find("Festín")).map((p) => [p.name, p.quantity, p.soldOut]), [["Popcorn", 1, false], ["Papas", 2, false], ["Dorime", 5, false]]);
  const { order } = ok(await sell(central, combo.variant), 201);
  assert.equal(order.total, 38.65);
  assert.deepEqual(JSON.parse(order.items[0].choices).map((c) => [c.group, c.name, c.units]), [["Incluye", "Popcorn", 1], ["Incluye", "Papas", 2], ["Incluye", "Dorime", 5]]);
});

test("el popcorn del combo gasta su límite del día, y sin él no se vende el combo", opts, async () => {
  const twoLeft = await sell(central, combo.variant, 3);
  assert.deepEqual([twoLeft.status, /De Popcorn solo quedan 2/.test(twoLeft.json.message)], [400, true], twoLeft.text);
  ok(await sell(central, popcorn.variant, 1), 201);
  ok(await sell(central, combo.variant), 201);
  assert.equal(parts(await find("Festín"))[0].soldOut, true);
  assert.equal((await find("Popcorn")).variants[0].leftToday, 0);
  assert.equal((await sell(central, combo.variant)).status, 400);
  ok(await mine("PUT", `/menu/variants/${popcorn.variant}`, { stockLimit: null }));
});

test("ocultar un producto o agotar la variedad fija agota el combo en ese local", opts, async () => {
  ok(await change(papas, { isActive: false }));
  assert.equal(parts(await find("Festín"))[1].soldOut, true);
  assert.match((await sell(central, combo.variant)).json.message, /se agotó Papas/);
  ok(await change(papas, { isActive: true }));
  ok(await at(branch.id, "PUT", `/menu/choices/${dorime}/sold-out`, { soldOut: true }));
  const copy = await find("Festín", branch.slug);
  assert.deepEqual(parts(copy).map((p) => p.soldOut), [false, false, true]);
  assert.equal((await sell(branch.id, copy.variants[0].id)).status, 400);
  ok(await sell(central, combo.variant), 201);
  ok(await at(branch.id, "PUT", `/menu/choices/${dorime}/sold-out`, { soldOut: false }));
  ok(await sell(branch.id, copy.variants[0].id), 201);
});

test("no se guarda un combo imposible, ni se borra lo que un combo usa", opts, async () => {
  const other = await newDish("Otro combo", 5);
  for (const includes of [[{ portion: combo.variant, quantity: 1 }], [{ portion: other.variant, quantity: 1 }], [{ portion: 99999999, quantity: 1 }], [{ choice: 99999999, quantity: 1 }]]) assert.equal((await change(other, { includes })).status, 400);
  assert.equal((await change(papas, { includes: [{ portion: beer.variant, quantity: 1 }] })).status, 400, "Papas ya está en un combo");
  const alone = await newDish("Solo del combo", 1);
  ok(await change(other, { includes: [{ portion: alone.variant, quantity: 1 }, { choice: dorime, quantity: 5 }] }));
  for (const path of [`/menu/items/${alone.item}`, `/menu/variants/${alone.variant}`, `/menu/choices/${dorime}`, `/menu/lists/${list}`]) assert.equal((await mine("DELETE", path)).status, 409, path);
  ok(await mine("DELETE", `/menu/items/${other.item}`));
});

test("fuera de sus días y horas se ve pero no se vende; en otro local ni se ve", opts, async () => {
  const lunch = await newDish("Lunch", 6);
  const local = new Date(Date.now() - 5 * 3600e3);
  const today = local.getUTCDay();
  ok(await change(lunch, { saleRules: { days: [(today + 2) % 7] } }));
  const closed = (await find("Lunch")).sale;
  assert.equal(closed.open, false);
  assert.match(closed.label, /^Disponible los /);
  for (const res of [await sell(central, lunch.variant), await web(lunch.variant)]) assert.deepEqual([res.status, /no se puede pedir ahora. Disponible/.test(res.json.message)], [400, true], res.text);
  ok(await change(lunch, { saleRules: { places: [branch.id] } }));
  assert.equal(await find("Lunch"), undefined);
  assert.match((await sell(central, lunch.variant)).json.message, /ya no se vende en este local/);
  const copy = await find("Lunch", branch.slug);
  assert.deepEqual(copy.sale, { open: true, label: null });
  ok(await sell(branch.id, copy.variants[0].id), 201);
  ok(await change(lunch, { saleRules: { endsOn: "2020-01-01" } }));
  assert.equal(await find("Lunch", branch.slug), undefined);
  ok(await change(lunch, { saleRules: null }));
  ok(await sell(central, lunch.variant), 201);
  const inBranch = await at(branch.id, "PUT", `/menu/items/${copy.id}`, { saleRules: null });
  assert.equal(inBranch.status, 409);
});

test("la cerveza pide ser mayor de 18, y el pedido avisa que se pida la cédula", opts, async () => {
  ok(await change(beer, { adultsOnly: true }));
  assert.equal((await find("Cerveza")).adultsOnly, true);
  const refused = await web(beer.variant);
  assert.deepEqual([refused.status, refused.json.code], [400, "ADULTS_ONLY"], refused.text);
  assert.equal(ok(await web(beer.variant, { isAdult: true }), 201).order.needsId, true);
  assert.equal(ok(await web(papas.variant), 201).order.needsId, false);
  assert.equal(ok(await sell(central, beer.variant), 201).order.needsId, true);
  ok(await change(combo, { includes: [{ portion: beer.variant, quantity: 1 }] }));
  assert.equal((await web(combo.variant)).json.code, "ADULTS_ONLY", "también dentro de un combo");
});

test("el aviso de alergias de la central sale en sus sucursales", opts, async () => {
  ok(await mine("PUT", `/restaurants/${central}`, { menuNotice: "Puede contener maní." }));
  for (const slug of [undefined, branch.slug]) assert.equal((await catalog(slug)).restaurant.menuNotice, "Puede contener maní.");
  assert.equal((await mine("PUT", `/restaurants/${central}`, { menuNotice: "x".repeat(301) })).status, 400);
});
