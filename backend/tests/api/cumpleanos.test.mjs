// Birthday gift: the conditions of the restaurant, once a year in the whole brand, and an order that keeps it
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { adminSession, api, configError, login, newCustomer, testCedula, TEST_PASSWORD } from "./helpers.mjs";

const opts = { skip: configError };
const stamp = Date.now();
const slug = `cumple-${stamp}`;
let admin, owner, central, branch, category, dish, rolls, beer, turn = 0;

const ok = (res, status = 200) => {
  assert.equal(res.status, status, res.text);
  return res.json;
};
const at = (id, method, path, body) => api(method, `/api${path}`, { token: owner.token, restaurantId: id, body });
const mine = (method, path, body) => at(central, method, path, body);
const newDish = async (name, price, more) => {
  const item = ok(await mine("POST", "/menu/items", { name, categoryId: category }), 201).menuItem.id;
  const variant = ok(await mine("POST", "/menu/variants", { menuItemId: item, name: "Unidad", price }), 201).variant.id;
  if (more) ok(await mine("PUT", `/menu/items/${item}`, more));
  return { item, variant };
};
const setGift = (more = {}, id = central) => at(id, "PUT", `/restaurants/${id}`, { birthdayGift: { on: true, portion: rolls.variant, daysBefore: 3, daysAfter: 3, minOrder: 0, freeExtras: true, types: ["TAKEOUT", "DELIVERY"], ...more } });
// "1990-..." of today plus some days, with the date of Ecuador
const birth = (days = 0) => `1990${new Date(Date.now() - 5 * 3600e3 + days * 86400e3).toISOString().slice(4, 10)}`.replace("1990-02-29", "1992-02-29");
const saveDate = async (who, birthDate) => ok(await api("PUT", "/api/auth/profile", { token: who.token, body: { birthDate } })).user.birthDate;
const person = async (days = 0) => {
  const who = await newCustomer(`cumple${++turn}`);
  if (days !== null) await saveDate(who, birth(days));
  return who;
};
const offer = async (who, place = slug) => ok(await api("GET", `/api/restaurants/public/catalog/${place}/birthday-gift`, { token: who.token })).gift;
const order = (who, { place = slug, variant = dish.variant, choices = [{ group: "Sabor", name: "Dorime" }], quantity = 1, ...more } = {}) =>
  api("POST", `/api/restaurants/public/catalog/${place}/order`, { from: "10.77.0.9", token: who?.token, body: { type: "TAKEOUT", customerName: `Ana ${++turn}`, deliveryPhone: "0991112233", paymentMethod: "CASH", items: [{ variantId: variant, quantity }], birthdayGift: { choices }, ...more } });
const giftOf = (res) => res.order.items.find((item) => item.giftFor);
const says = (res, status, text) => assert.ok(res.status === status && text.test(res.json.message), res.text);

before(async () => {
  if (opts.skip) return;
  admin = await adminSession();
  const username = `cumple${stamp}`;
  ok(await api("POST", "/api/auth/register-owner", { body: { username, password: TEST_PASSWORD, name: "Dueño Cumple", email: `${username}@example.test`, phone: "0991234567", cedula: testCedula(), restaurantName: `Cumple ${stamp}`, slug, address: "Calle Uno" } }), 201);
  central = ok(await api("GET", "/api/restaurants", { token: admin.token })).restaurants.find((r) => r.slug === slug).id;
  ok(await api("POST", `/api/restaurants/${central}/approve`, { token: admin.token, body: {} }));
  owner = await login(username, TEST_PASSWORD);
  category = ok(await mine("POST", "/menu/categories", { name: "Todo" }), 201).category.id;
  dish = await newDish("Ramen", 8);
  beer = await newDish("Cerveza", 2.5, { adultsOnly: true });
  rolls = await newDish("Rollos", 4.5, { groups: [{ name: "Sabor", required: true, max: 1, choices: [{ name: "Dorime", price: 0 }, { name: "Especial", price: 1 }] }] });
  branch = ok(await api("POST", "/api/branches", { token: owner.token, body: { name: `Cumple Norte ${stamp}`, address: "Av. Norte", phone: "0991234567", mapLatitude: -0.1, mapLongitude: -78.48 } }), 201).branch;
  ok(await api("POST", `/api/restaurants/${branch.id}/approve`, { token: admin.token, body: {} }));
});

test("el dueño decide el regalo: un plato de su carta, sin alcohol y desde el local principal", opts, async () => {
  const who = await person();
  assert.equal(await offer(who), null, "nadie regala sin decidirlo");
  assert.equal((await setGift({ portion: beer.variant })).status, 400);
  assert.equal((await setGift({ portion: 999999999 })).status, 400);
  assert.equal((await setGift({ daysAfter: 40 })).status, 400);
  assert.equal((await setGift({}, branch.id)).status, 400);
  ok(await setGift({ on: false }));
  assert.equal(await offer(who), null);
  ok(await setGift());
  assert.equal((await offer(who)).variantId, rolls.variant);
});

test("la fecha se guarda, se corrige y se borra; sin fecha se invita y fuera de esos días no hay regalo", opts, async () => {
  const who = await person(null);
  const invited = await offer(who);
  assert.deepEqual([invited.until, invited.birthDate], [null, null]);
  says(await order(who), 400, /en los días de tu cumpleaños/);
  assert.equal((await api("PUT", "/api/auth/profile", { token: who.token, body: { birthDate: "1990-02-30" } })).status, 400);
  assert.equal(await saveDate(who, birth(3)), birth(3));
  assert.ok((await offer(who)).until);
  await saveDate(who, birth(30));
  assert.equal(await offer(who), null);
  says(await order(who), 400, /en los días de tu cumpleaños/);
  assert.equal(await saveDate(who, null), null);
  assert.equal(ok(await api("GET", "/api/auth/profile", { token: who.token })).user.birthDate, null);
});

test("va gratis con el pedido, dice que es un regalo y no se repite ni en otro local ni con otra fecha", opts, async () => {
  const who = await person();
  says(await order(who, { choices: [] }), 400, /Sabor/);
  const done = ok(await order(who, { choices: [{ group: "Sabor", name: "Especial" }] }), 201);
  assert.equal(done.order.total, 8);
  const line = giftOf(done);
  assert.deepEqual([line.price, line.quantity, line.variantId], [0, 1, rolls.variant]);
  assert.deepEqual(JSON.parse(line.choices).map((c) => [c.group, c.name, c.price]), [["Regalo", "Cumpleaños", 0], ["Sabor", "Especial", 0]]);
  assert.equal(await offer(who), null);
  says(await order(who, { quantity: 2 }), 400, /Ya usaste/);
  await saveDate(who, birth(2));
  says(await order(who, { quantity: 3 }), 400, /Ya usaste/);
  const menu = ok(await api("GET", `/api/restaurants/public/catalog/${branch.slug}`)).menuCategories.flatMap((c) => c.items);
  says(await order(who, { place: branch.slug, variant: menu.find((i) => i.name === "Ramen").variants[0].id }), 400, /Ya usaste/);
  ok(await at(central, "PUT", `/orders/${done.order.id}/status`, { status: "CANCELLED", cancelReason: "Prueba de regalo" }));
  assert.ok(await offer(who), "un pedido cancelado devuelve el regalo");
});

test("el local de la marca también lo da, con el plato de su propia carta", opts, async () => {
  const who = await person();
  const menu = ok(await api("GET", `/api/restaurants/public/catalog/${branch.slug}`)).menuCategories.flatMap((c) => c.items);
  const of = (name) => menu.find((i) => i.name === name).variants[0].id;
  assert.equal((await offer(who, branch.slug)).variantId, of("Rollos"));
  assert.equal(giftOf(ok(await order(who, { place: branch.slug, variant: of("Ramen") }), 201)).variantId, of("Rollos"));
  assert.equal(await offer(who), null);
});

test("dos pedidos a la vez no dan dos regalos", opts, async () => {
  const who = await person();
  const both = await Promise.all([order(who, { quantity: 1 }), order(who, { quantity: 2 })]);
  assert.deepEqual(both.map((res) => res.status).sort(), [201, 400], both.map((res) => res.text).join("\n"));
});

test("se respetan la compra mínima, el tipo de pedido, la sesión y los extras que se cobran", opts, async () => {
  ok(await setGift({ minOrder: 20, freeExtras: false, types: ["TAKEOUT"] }));
  const who = await person();
  const special = [{ group: "Sabor", name: "Especial" }];
  says(await order(who, { quantity: 2 }), 400, /al menos \$20\.00/);
  assert.equal((await order(null, { quantity: 3 })).status >= 400, true);
  const done = ok(await order(who, { quantity: 3, choices: special }), 201);
  assert.deepEqual([done.order.total, giftOf(done).price], [25, 1]);
  ok(await setGift({ types: ["DELIVERY"] }));
  says(await order(await person()), 400, /no vale para este tipo/);
  ok(await setGift());
});

test("la caja cambia el pedido y el regalo queda igual", opts, async () => {
  const who = await person();
  const { order: placed } = ok(await order(who), 201);
  const ids = placed.items.map((item) => item.id);
  const line = placed.items.find((item) => item.giftFor);
  const send = (items) => at(central, "PUT", `/orders/${placed.id}`, { type: "TAKEOUT", customerName: placed.customerName, deliveryPhone: "0991112233", expectedItemIds: ids, items });
  const changed = ok(await send([{ variantId: dish.variant, quantity: 2 }, { variantId: rolls.variant, quantity: 1, isGift: true, choices: [{ group: "Sabor", name: "Dorime" }] }]));
  assert.equal(changed.order.total, 16);
  const gifts = changed.order.items.filter((item) => item.variantId === rolls.variant);
  assert.deepEqual(gifts.map((item) => [item.id, item.price, item.giftFor]), [[line.id, 0, line.giftFor]]);
});
