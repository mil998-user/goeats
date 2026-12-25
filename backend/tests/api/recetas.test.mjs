// Each variety and each part of a combo takes its supplies from the place that sold it
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { adminSession, api, configError, login, testCedula, TEST_PASSWORD } from "./helpers.mjs";

const opts = { skip: configError };
const stamp = Date.now();
let admin, owner, central, branch, category, list, dorime, golden, soda, roll, popcorn, combo;
const supply = {};

const ok = (res, status = 200) => {
  assert.equal(res.status, status, res.text.slice(0, 300));
  return res.json;
};
const at = (id, method, path, body, who = owner) => api(method, `/api${path}`, { token: who.token, restaurantId: id, body });
const mine = (method, path, body) => at(central, method, path, body);
const supplies = async (id = central) => ok(await at(id, "GET", "/inventory/supplies")).supplies;
const stock = async (id = central) => Object.fromEntries((await supplies(id)).map((s) => [s.name, Math.round(s.stock * 1000) / 1000]));
const recipes = async (id = central) => ok(await at(id, "GET", "/menu/recipes"));
const pick = (name, units) => ({ group: "Variedades", name, units });
let turn = 0;
const order = async (id, items) => ok(await at(id, "POST", "/orders", { type: "TAKEOUT", customerName: `Receta ${++turn} ${stamp}`, items }), 201).order;
const move = async (id, orderId, status, more) => ok(await at(id, "PUT", `/orders/${orderId}/status`, { status, ...more }));
async function sell(id, items) {
  const { id: orderId, total } = await order(id, items);
  await move(id, orderId, "READY");
  ok(await at(id, "POST", "/sales", { orderId, docTypeId: 1, paymentCash: total }), 201);
  return orderId;
}
const openCash = async (id) => {
  const { register } = ok(await at(id, "POST", "/cash/registers", { name: "Caja" }), 201);
  ok(await at(id, "POST", "/cash/sessions/open", { cashRegisterId: register.id, openAmount: 0 }), 201);
};
const newDish = async (name, price) => {
  const item = ok(await mine("POST", "/menu/items", { name, categoryId: category }), 201).menuItem.id;
  return { item, variant: ok(await mine("POST", "/menu/variants", { menuItemId: item, name: "Unidad", price }), 201).variant.id };
};
const dishRecipe = (id, variant, ingredients) => at(id, "POST", `/menu/variants/${variant}/recipe`, { ingredients });
const choiceRecipe = (id, choice, ingredients, units) => at(id, "PUT", `/menu/choices/${choice}/recipe`, { ingredients, units });

before(async () => {
  if (opts.skip) return;
  admin = await adminSession();
  const username = `rec${stamp}`;
  ok(await api("POST", "/api/auth/register-owner", { body: { username, password: TEST_PASSWORD, name: "Dueño Receta", email: `${username}@example.test`, phone: "0991234567", cedula: testCedula(), restaurantName: `Recetas ${stamp}`, slug: `rec-${stamp}`, address: "Calle Uno" } }), 201);
  central = ok(await api("GET", "/api/restaurants", { token: admin.token })).restaurants.find((r) => r.slug === `rec-${stamp}`).id;
  ok(await api("POST", `/api/restaurants/${central}/approve`, { token: admin.token, body: {} }));
  owner = await login(username, TEST_PASSWORD);
  const [kind] = ok(await mine("GET", "/inventory/categories")).categories;
  const [unit] = ok(await mine("GET", "/inventory/units")).units;
  for (const name of ["Arroz", "Salmón", "Caja", "Aceite", "Lata"]) supply[name] = ok(await mine("POST", "/inventory/supplies", { name, categoryId: kind.id, unitId: unit.id, stock: 1000, cost: 0.5, minStock: 10 }), 201).supply.id;
  list = ok(await mine("POST", "/menu/lists", { name: "Variedades" }), 201).list.id;
  const drinks = ok(await mine("POST", "/menu/lists", { name: "Bebidas" }), 201).list.id;
  const add = async (to, name) => ok(await mine("POST", `/menu/lists/${to}/choices`, { name }), 201).id;
  [dorime, golden, soda] = [await add(list, "Dorime"), await add(list, "Golden"), await add(drinks, "Cola")];
  category = ok(await mine("POST", "/menu/categories", { name: "Sushi" }), 201).category.id;
  roll = await newDish("Rollo", 12.75);
  popcorn = await newDish("Popcorn", 3.75);
  combo = await newDish("Festín", 20);
  ok(await mine("PUT", `/menu/items/${roll.item}`, { groups: [
    { name: "Variedades", required: true, max: 3, choices: [], listId: list, step: 5, unitName: "bocados", sizes: [{ portion: roll.variant, units: 15, max: 3 }] },
    { name: "Bebida", required: false, max: 1, choices: [], listId: drinks },
  ] }));
  ok(await mine("PUT", `/menu/items/${combo.item}`, { includes: [{ portion: popcorn.variant, quantity: 2 }, { choice: dorime, quantity: 5 }] }));
  branch = ok(await api("POST", "/api/branches", { token: owner.token, body: { name: `Recetas Norte ${stamp}`, address: "Av. Norte", phone: "0991234567", mapLatitude: -0.1, mapLongitude: -78.48 } }), 201).branch;
  ok(await api("POST", `/api/restaurants/${branch.id}/approve`, { token: admin.token, body: {} }));
  for (const id of [central, branch.id]) await openCash(id);
});

test("se escribe la receta de una variedad para sus bocados, y la de un plato", opts, async () => {
  const empty = await recipes();
  assert.deepEqual(empty.lists[0].choices.map((c) => [c.name, c.ingredients]), [["Dorime", 0], ["Golden", 0]]);
  assert.deepEqual([empty.lists[0].step, empty.lists[0].unitName, empty.lists[1].step], [5, "bocados", 1]);
  assert.deepEqual(empty.dishes.map((d) => [d.name, d.hasParts]), [["Rollo", true], ["Popcorn", false], ["Festín", true]]);
  ok(await choiceRecipe(central, dorime, [{ supplyId: supply.Arroz, quantity: 100 }], 10));
  ok(await choiceRecipe(central, golden, [{ supplyId: supply.Arroz, quantity: 100 }, { supplyId: supply["Salmón"], quantity: 50 }], 10));
  ok(await choiceRecipe(central, soda, [{ supplyId: supply.Lata, quantity: 1 }], 1));
  ok(await dishRecipe(central, roll.variant, [{ supplyId: supply.Caja, quantity: 1 }]));
  ok(await dishRecipe(central, popcorn.variant, [{ supplyId: supply.Aceite, quantity: 30 }]));
  const saved = ok(await mine("GET", `/menu/choices/${golden}/recipe`));
  assert.deepEqual([saved.units, saved.recipe.map((r) => [r.supply.name, r.quantity])], [10, [["Arroz", 100], ["Salmón", 50]]]);
  assert.deepEqual((await recipes()).lists[0].choices.map((c) => c.ingredients), [1, 2]);
});

test("vender el rollo descuenta la caja, cada variedad por sus bocados y la bebida", opts, async () => {
  const start = await stock();
  const id = await sell(central, [{ variantId: roll.variant, quantity: 1, choices: [pick("Dorime", 5), pick("Golden", 10), { group: "Bebida", name: "Cola" }] }]);
  const end = await stock();
  assert.deepEqual(Object.keys(end).map((name) => [name, start[name] - end[name]]).sort(), [["Aceite", 0], ["Arroz", 150], ["Caja", 1], ["Lata", 1], ["Salmón", 50]]);
  const moves = ok(await mine("GET", "/inventory/movements")).movements.filter((m) => m.orderId === id);
  assert.deepEqual([moves.length, moves.every((m) => m.reason === "VENTA" && m.type === "OUT")], [4, true]);
});

test("vender el combo descuenta cada parte, y si se cancela ya hecho queda como desperdicio", opts, async () => {
  const start = await stock();
  await sell(central, [{ variantId: combo.variant, quantity: 2 }]);
  const sold = await stock();
  assert.deepEqual([start.Aceite - sold.Aceite, start.Arroz - sold.Arroz], [120, 100]);
  const wasted = await order(central, [{ variantId: combo.variant, quantity: 1 }]);
  await move(central, wasted.id, "READY");
  await move(central, wasted.id, "CANCELLED", { cancelReason: "El cliente no vino a retirarlo" });
  const end = await stock();
  assert.deepEqual([sold.Aceite - end.Aceite, sold.Arroz - end.Arroz], [60, 50]);
  const reasons = ok(await mine("GET", "/inventory/movements")).movements.filter((m) => m.orderId === wasted.id).map((m) => m.reason);
  assert.deepEqual(reasons, ["DESPERDICIO", "DESPERDICIO"]);
});

test("una receta mal escrita no borra la que había", opts, async () => {
  for (const [ingredients, units] of [[[{ supplyId: supply.Arroz, quantity: 0 }], 5], [[{ supplyId: 99999999, quantity: 1 }], 5], [[{ supplyId: supply.Arroz, quantity: 1 }], 0], [[{ supplyId: supply.Arroz, quantity: 1 }], 2.5], ["x", 5]]) assert.equal((await choiceRecipe(central, dorime, ingredients, units)).status, 400);
  assert.equal((await dishRecipe(central, popcorn.variant, [{ supplyId: supply.Aceite, quantity: "nada" }])).status, 400);
  assert.equal((await choiceRecipe(central, 99999999, [], 5)).status, 404);
  assert.equal(ok(await mine("GET", `/menu/choices/${dorime}/recipe`)).recipe.length, 1);
  assert.equal(ok(await mine("GET", `/menu/variants/${popcorn.variant}/recipe`)).recipe.length, 1);
});

test("otra sucursal tiene su inventario: copia las recetas y descuenta solo lo suyo", opts, async () => {
  assert.equal((await mine("POST", "/menu/recipes/copy", {})).status, 409, "la central no copia de nadie");
  const before = await recipes(branch.id);
  assert.deepEqual([before.central, before.lists[0].choices.map((c) => c.ingredients)], [`Recetas ${stamp}`, [0, 0]]);
  // The branch already has its rice and wrote one recipe by itself
  const rice = (await supplies()).find((s) => s.name === "Arroz");
  const ownRice = ok(await at(branch.id, "POST", "/inventory/supplies", { name: "arroz", categoryId: rice.categoryId, unitId: rice.unitId, stock: 500 }), 201).supply.id;
  ok(await choiceRecipe(branch.id, dorime, [{ supplyId: ownRice, quantity: 20 }], 5));
  assert.equal((await choiceRecipe(branch.id, golden, [{ supplyId: supply.Arroz, quantity: 1 }], 5)).status, 400, "un insumo de otro local");
  const copied = ok(await at(branch.id, "POST", "/menu/recipes/copy", {}));
  assert.deepEqual([copied.supplies, copied.recipes], [4, 4]);
  assert.deepEqual(await stock(branch.id), { arroz: 500, Aceite: 0, Caja: 0, Lata: 0, "Salmón": 0 });
  const again = ok(await at(branch.id, "POST", "/menu/recipes/copy", {}));
  assert.deepEqual([again.supplies, again.recipes], [0, 0]);

  const start = await stock();
  const copy = (await recipes(branch.id)).dishes.find((d) => d.name === "Rollo").id;
  await sell(branch.id, [{ variantId: copy, quantity: 1, choices: [pick("Dorime", 5), pick("Golden", 10)] }]);
  assert.deepEqual(await stock(), start, "la central no gasta nada");
  assert.deepEqual(await stock(branch.id), { arroz: 380, Aceite: 0, Caja: -1, Lata: 0, "Salmón": -50 });

  const festin = (await recipes(branch.id)).dishes.find((d) => d.name === "Festín").id;
  await sell(branch.id, [{ variantId: festin, quantity: 1 }]);
  assert.deepEqual([(await stock(branch.id)).Aceite, (await stock(branch.id)).arroz], [-60, 360], "el popcorn del combo es el de la sucursal");

  assert.equal(ok(await at(branch.id, "POST", "/menu/recipes/copy", { replace: true })).recipes, 5);
  const now = ok(await at(branch.id, "GET", `/menu/choices/${dorime}/recipe`));
  assert.deepEqual([now.units, now.recipe[0].quantity, now.recipe[0].supplyId], [10, 100, ownRice]);
});

test("los movimientos llegan por partes y por insumo, y el insumo dice en cuántas recetas está", opts, async () => {
  const first = ok(await mine("GET", "/inventory/movements?take=2"));
  assert.deepEqual([first.movements.length, first.more], [2, true]);
  const next = ok(await mine("GET", `/inventory/movements?take=2&before=${first.movements[1].id}`));
  assert.ok(next.movements.every((m) => m.id < first.movements[1].id));
  const rice = ok(await mine("GET", `/inventory/movements?supplyId=${supply.Arroz}`));
  assert.ok(rice.movements.length > 0 && rice.movements.every((m) => m.supplyId === supply.Arroz));
  assert.deepEqual(ok(await at(branch.id, "GET", `/inventory/movements?supplyId=${supply.Arroz}`)).movements, []);
  assert.equal((await supplies()).find((s) => s.name === "Arroz").recipes, 2);
});

test("las recetas las cambia el dueño, y nadie de fuera las ve", opts, async () => {
  const other = await login(process.env.TEST_OWNER_USER, process.env.TEST_OWNER_PASSWORD);
  assert.equal((await api("GET", `/api/menu/choices/${dorime}/recipe`, { token: other.token })).status, 404);
  assert.equal((await api("GET", "/api/menu/recipes")).status, 401);
});
