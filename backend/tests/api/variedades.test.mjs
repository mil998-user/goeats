// Lists of the restaurant (varieties, drinks), bites shared out among them, and what each place ran out of
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { adminSession, api, API_URL, configError, login, newCustomer, testCedula, TEST_PASSWORD } from "./helpers.mjs";

const opts = { skip: configError };
const stamp = Date.now();
const PICTURE = `data:image/png;base64,${Buffer.from("foto de prueba").toString("base64")}`;
let admin, owner, stranger, customer, central, branch, rolls, drinks, dish, five, twenty;

const ok = (res, status = 200) => {
  assert.equal(res.status, status, res.text);
  return res.json;
};
const newOwner = async (tag) => {
  const username = `var${tag}${stamp}`;
  ok(await api("POST", "/api/auth/register-owner", { body: { username, password: TEST_PASSWORD, name: `Dueño ${tag}`, email: `${username}@example.test`, phone: "0991234567", cedula: testCedula(), restaurantName: `Sushi ${tag} ${stamp}`, slug: `sushi-${tag}-${stamp}`, address: "Calle Uno" } }), 201);
  const { id } = ok(await api("GET", "/api/restaurants", { token: admin.token })).restaurants.find((r) => r.slug === `sushi-${tag}-${stamp}`);
  ok(await api("POST", `/api/restaurants/${id}/approve`, { token: admin.token, body: {} }));
  return { ...(await login(username, TEST_PASSWORD)), restaurantId: id };
};
const at = (restaurantId, method, path, body, who = owner) => api(method, `/api${path}`, { token: who.token, restaurantId, body });
const mine = (method, path, body) => at(central, method, path, body);
const lists = async (id = central) => ok(await at(id, "GET", "/menu/lists")).lists;
const choice = async (name, id = central) => (await lists(id)).flatMap((l) => l.choices).find((c) => c.name === name);
const catalog = async (slug) => ok(await api("GET", `/api/restaurants/public/catalog/${slug}`)).menuCategories.flatMap((c) => c.items).find((i) => i.name === "Rollos");
const pick = (name, units) => ({ group: "Variedades", name, units });
const COLA = { group: "Bebida", name: "Cola" };
let names = 0;
const sell = (id, variantId, choices) => at(id, "POST", "/orders", { type: "TAKEOUT", customerName: `Rollo ${++names} ${stamp}`, items: [{ variantId, quantity: 1, choices }] });

before(async () => {
  if (opts.skip) return;
  admin = await adminSession();
  [owner, stranger] = [await newOwner("a"), await newOwner("b")];
  customer = await newCustomer("var");
  central = owner.restaurantId;
  rolls = ok(await mine("POST", "/menu/lists", { name: "Variedades" }), 201).list.id;
  drinks = ok(await mine("POST", "/menu/lists", { name: "Bebidas" }), 201).list.id;
  for (const body of [{ name: "Dorime", kind: "Tempura", description: "Con Dorito", image: PICTURE }, { name: "Tako", kind: "Tempura", isSpicy: true }, { name: "Golden Sake", kind: "Tempura", price: 1 }]) ok(await mine("POST", `/menu/lists/${rolls}/choices`, body), 201);
  for (const name of ["Cola", "Naranja"]) ok(await mine("POST", `/menu/lists/${drinks}/choices`, { name }), 201);
  const category = ok(await mine("POST", "/menu/categories", { name: "Sushi" }), 201).category.id;
  dish = ok(await mine("POST", "/menu/items", { name: "Rollos", categoryId: category }), 201).menuItem.id;
  five = ok(await mine("POST", "/menu/variants", { menuItemId: dish, name: "5 bocados", price: 4.75 }), 201).variant.id;
  twenty = ok(await mine("POST", "/menu/variants", { menuItemId: dish, name: "20 bocados", price: 14.75 }), 201).variant.id;
  ok(await mine("PUT", `/menu/items/${dish}`, { groups: [
    { name: "Variedades", required: true, max: 1, choices: [], listId: rolls, step: 5, unitName: "bocados", sizes: [{ portion: five, units: 5, max: 1 }, { portion: twenty, units: 20, max: 3 }] },
    { name: "Bebida", required: true, max: 1, choices: [], listId: drinks, portions: [twenty] },
  ] }));
  branch = ok(await api("POST", "/api/branches", { token: owner.token, body: { name: `Sushi Norte ${stamp}`, address: "Av. Norte", phone: "0991234567", mapLatitude: -0.1, mapLongitude: -78.48 } }), 201).branch;
  ok(await api("POST", `/api/restaurants/${branch.id}/approve`, { token: admin.token, body: {} }));
});

test("la carta muestra las variedades de la lista, con su foto aparte", opts, async () => {
  const item = await catalog(`sushi-a-${stamp}`);
  const [small, big] = ["5 bocados", "20 bocados"].map((name) => JSON.parse(item.variants.find((v) => v.name === name).options).groups);
  assert.deepEqual([small.length, small[0].units, big.length, big[0].units, big[0].max], [1, 5, 2, 20, 3]);
  const [dorime, tako, golden] = big[0].choices;
  assert.deepEqual([dorime.kind, dorime.description, tako.isSpicy, tako.picture, golden.price], ["Tempura", "Con Dorito", true, null, 1]);
  assert.ok(!item.variants[0].options.includes("base64"));
  const res = await fetch(`${API_URL}/api${dorime.picture}`);
  assert.deepEqual([res.status, res.headers.get("content-type"), await res.text()], [200, "image/png", "foto de prueba"]);
});

test("el servidor cobra una vez cada especial y guarda los bocados", opts, async () => {
  const { order } = ok(await sell(central, twenty, [pick("Golden Sake", 15), { ...pick("Dorime", 5), price: 50 }, COLA]), 201);
  assert.equal(order.total, 15.75);
  assert.deepEqual(JSON.parse(order.items[0].choices).map((c) => [c.name, c.units ?? 0]), [["Dorime", 5], ["Golden Sake", 15], ["Cola", 0]]);
  const short = await sell(central, twenty, [pick("Dorime", 15), COLA]);
  assert.deepEqual([short.status, /trae 20 bocados y elegiste 15/.test(short.json.message)], [400, true], short.text);
  assert.equal((await sell(central, twenty, [pick("Dorime", 20)])).status, 400, "falta la bebida");
});

test("el cliente también lo pide desde la web", opts, async () => {
  const send = (choices) => api("POST", `/api/restaurants/public/catalog/sushi-a-${stamp}/order`, { from: "10.77.0.1", token: customer.token, body: { type: "TAKEOUT", customerName: "Ana Rollo", deliveryPhone: "0991112233", paymentMethod: "CASH", items: [{ variantId: five, quantity: 2, choices }] } });
  assert.equal((await send([])).status, 400);
  assert.equal(ok(await send([pick("Golden Sake", 5)]), 201).order.total, 11.5);
});

test("la sucursal vende con las listas de la central y agota lo suyo", opts, async () => {
  const item = ok(await at(branch.id, "GET", "/menu/categories")).categories.flatMap((c) => c.items).find((i) => i.name === "Rollos");
  const copy = item.variants.find((v) => v.name === "20 bocados");
  assert.notEqual(copy.id, twenty);
  assert.equal(JSON.parse(copy.options).groups.length, 2, "también lo que vale solo para una presentación");
  const tako = await choice("Tako");
  ok(await at(branch.id, "PUT", `/menu/choices/${tako.id}/sold-out`, { soldOut: true }));
  assert.deepEqual([(await choice("Tako", branch.id)).soldOut, (await choice("Tako")).soldOut], [true, false]);
  const gone = await sell(branch.id, copy.id, [pick("Tako", 20), COLA]);
  assert.deepEqual([gone.status, gone.json.message], [400, "Tako se agotó. Elige otra opción en Rollos."]);
  ok(await sell(central, twenty, [pick("Tako", 20), COLA]), 201);
  assert.equal((await at(branch.id, "PUT", `/menu/choices/${tako.id}`, { name: "Otro" })).status, 404, "la lista se cambia en la central");
  ok(await at(branch.id, "PUT", `/menu/choices/${tako.id}/sold-out`, { soldOut: false }));
  ok(await sell(branch.id, copy.id, [pick("Tako", 20), COLA]), 201);
});

test("un pedido guardado conserva lo elegido aunque se agote o cambie de precio", opts, async () => {
  const choices = [pick("Golden Sake", 20), COLA];
  const saved = ok(await sell(central, twenty, choices), 201).order;
  const golden = await choice("Golden Sake");
  ok(await mine("PUT", `/menu/choices/${golden.id}`, { price: 3 }));
  ok(await mine("PUT", `/menu/choices/${golden.id}/sold-out`, { soldOut: true }));
  const again = ok(await mine("PUT", `/orders/${saved.id}`, { customerName: saved.customerName, items: [{ variantId: twenty, quantity: 2, choices }] })).order;
  assert.equal(again.total, 31.5);
  ok(await mine("PUT", `/menu/choices/${golden.id}`, { price: 1 }));
  ok(await mine("PUT", `/menu/choices/${golden.id}/sold-out`, { soldOut: false }));
});

test("revisa lo que se escribe y no toca lo de otro restaurante", opts, async () => {
  assert.equal((await mine("POST", "/menu/lists", { name: "variedades" })).status, 400, "nombre repetido");
  for (const body of [{ name: "" }, { name: "dorime" }, { name: "x", price: -1 }, { name: "x", image: "javascript:alert(1)" }, { name: "x".repeat(41) }]) assert.equal((await mine("POST", `/menu/lists/${rolls}/choices`, body)).status, 400, JSON.stringify(body));
  const dorime = await choice("Dorime");
  const theirs = (method, path, body) => at(stranger.restaurantId, method, path, body, stranger);
  assert.equal(ok(await theirs("GET", "/menu/lists")).lists.length, 0);
  assert.equal((await theirs("PUT", `/menu/choices/${dorime.id}/sold-out`, { soldOut: true })).status, 404);
  assert.equal((await theirs("DELETE", `/menu/lists/${rolls}`)).status, 404);
  const { category } = ok(await theirs("POST", "/menu/categories", { name: "Otra" }), 201);
  const { menuItem } = ok(await theirs("POST", "/menu/items", { name: "Plato", categoryId: category.id }), 201);
  assert.equal((await theirs("PUT", `/menu/items/${menuItem.id}`, { groups: [{ name: "V", required: true, max: 1, choices: [], listId: rolls }] })).status, 400);
  assert.equal((await api("GET", "/api/menu/lists")).status, 401);
});

test("una lista en uso no se borra; una libre sí", opts, async () => {
  const res = await mine("DELETE", `/menu/lists/${drinks}`);
  assert.deepEqual([res.status, res.json.message], [409, "\"Rollos\" usa esta lista. Quítala primero de ese plato."]);
  const free = ok(await mine("POST", "/menu/lists", { name: "Salsas" }), 201).list.id;
  ok(await mine("DELETE", `/menu/lists/${free}`));
});

test("en una caja cada rollo trae 5 bocados y hay que elegir todos los que caben", opts, async () => {
  for (const [name, price] of [["Oni", 0], ["Matsu", 0], ["California Especial", 1]]) ok(await mine("POST", `/menu/lists/${rolls}/choices`, { name, price }), 201);
  const categoryId = ok(await mine("POST", "/menu/categories", { name: "Cajas" }), 201).category.id;
  const box = ok(await mine("POST", "/menu/items", { name: "Caja", categoryId }), 201).menuItem.id;
  const portion = async (name, price) => ok(await mine("POST", "/menu/variants", { menuItemId: box, name, price }), 201).variant.id;
  const [fifteen, big] = [await portion("15 bocados", 12.75), await portion("20 bocados", 14.75)];
  ok(await mine("PUT", `/menu/items/${box}`, { groups: [{ name: "Rollos", different: true, required: true, max: 1, choices: [], listId: rolls, step: 5, unitName: "bocados", sizes: [{ portion: fifteen, units: 15, max: 3 }, { portion: big, units: 20, max: 3 }] }] }));
  const roll = (name, units = 5) => ({ group: "Rollos", name, units });
  const total = async (variant, ...rolls) => ok(await sell(central, variant, rolls), 201).order.total;
  assert.equal(await total(fifteen, roll("Dorime"), roll("Tako"), roll("Oni")), 12.75);
  assert.equal(await total(fifteen, roll("Dorime"), roll("Golden Sake"), roll("California Especial")), 14.75, "dos especiales");
  assert.equal(await total(big, roll("Dorime"), roll("Tako"), roll("Golden Sake", 10)), 15.75, "la que se repite suma una vez");
  const repeated = await sell(central, fifteen, [roll("Dorime", 10), roll("Tako")]);
  assert.deepEqual([repeated.status, repeated.json.message], [400, "En Caja elige 3 diferentes, con 5 bocados de cada elección."]);
  assert.equal((await sell(central, fifteen, [roll("Dorime", 3), roll("Tako", 4), roll("Oni", 8)])).status, 400);
  // The branch sells with the same rule
  const copy = ok(await at(branch.id, "GET", "/menu/categories")).categories.flatMap((c) => c.items).find((i) => i.name === "Caja").variants.find((v) => v.name === "15 bocados");
  assert.equal((await sell(branch.id, copy.id, [roll("Dorime", 15)])).status, 400);
  ok(await sell(branch.id, copy.id, [roll("Dorime"), roll("Tako"), roll("Matsu")]), 201);
});

test("las cajas y los combos salen en Menú solo si el restaurante los activa, y valen en sus locales", opts, async () => {
  const shown = async (id, who = owner) => ok(await at(id, "GET", "/menu/lists", undefined, who)).extras;
  assert.deepEqual([await shown(central), await shown(stranger.restaurantId, stranger)], [false, false]);
  assert.equal((await mine("PUT", `/restaurants/${central}`, { menuExtras: "si" })).status, 400);
  ok(await mine("PUT", `/restaurants/${central}`, { menuExtras: true }));
  assert.deepEqual([await shown(central), await shown(branch.id), await shown(stranger.restaurantId, stranger)], [true, true, false]);
});
