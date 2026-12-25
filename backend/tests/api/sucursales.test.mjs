// Branches: a restaurant opens others that inherit its menu, and the owner runs them all with one account
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { adminSession, api, API_URL, configError, login, newCustomer, testCedula, TEST_PASSWORD } from "./helpers.mjs";

const { io } = createRequire(new URL("../../../frontend/package.json", import.meta.url))("socket.io-client");

const opts = { skip: configError };
const noDb = !/@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL || "") && "Falta DATABASE_URL de una base de prueba en este equipo.";
const inDays = (days) => new Date(Date.now() + days * 86400000).toISOString();
const stamp = Date.now();
let admin, owner, other, customer, central, north, dish, big;

const ok = (res, status = 200) => {
  assert.equal(res.status, status, res.text);
  return res.json;
};
const newOwner = async (tag) => {
  const username = `own${tag}${stamp}`;
  ok(await api("POST", "/api/auth/register-owner", { body: { username, password: TEST_PASSWORD, name: `Dueño ${tag}`, email: `${username}@example.test`, phone: "0991234567", cedula: testCedula(), restaurantName: `Casa ${tag} ${stamp}`, slug: `casa-${tag}-${stamp}`, address: "Calle Uno" } }), 201);
  const { restaurants } = ok(await api("GET", "/api/restaurants", { token: admin.token }));
  const mine = restaurants.find((r) => r.slug === `casa-${tag}-${stamp}`);
  ok(await api("POST", `/api/restaurants/${mine.id}/approve`, { token: admin.token, body: {} }));
  return { ...(await login(username, TEST_PASSWORD)), restaurantId: mine.id };
};
const at = (restaurantId, method, path, body, who = owner) => api(method, path, { token: who.token, restaurantId, body });
const menuOf = async (id) => ok(await at(id, "GET", "/api/menu/categories?includeHidden=true")).categories;
const dishOf = async (id, name) => (await menuOf(id)).flatMap((c) => c.items).find((i) => i.name === name);
const publicDish = async (slug, name) => ok(await api("GET", `/api/restaurants/public/catalog/${slug}`)).menuCategories.flatMap((c) => c.items).find((i) => i.name === name);
const create = (body, who = owner) => api("POST", "/api/branches", { token: who.token, body });
const NORTH = { name: `Casa Norte ${stamp}`, address: "Av. del Norte", phone: "0991234567", mapLatitude: -0.1, mapLongitude: -78.48 };
const PICTURE = `data:image/png;base64,${Buffer.from("foto de prueba").toString("base64")}`;

before(async () => {
  if (opts.skip) return;
  admin = await adminSession();
  [owner, other] = [await newOwner("a"), await newOwner("b")];
  customer = await newCustomer("suc");
  central = owner.restaurantId;
  ok(await at(central, "PUT", `/api/restaurants/${central}`, { logo: PICTURE, description: "La casa de siempre" }));
  const category = ok(await at(central, "POST", "/api/menu/categories", { name: "Platos fuertes" }), 201).category;
  dish = ok(await at(central, "POST", "/api/menu/items", { name: "Seco de pollo", description: "Con arroz", image: PICTURE, categoryId: category.id }), 201).menuItem;
  big = ok(await at(central, "POST", "/api/menu/variants", { menuItemId: dish.id, name: "Grande", price: 8, promoPrice: 6, plusPromoPrice: 5, promoEndsAt: inDays(5) }), 201).variant;
});

test("el dueño crea una sucursal que copia el menú y espera la aprobación", opts, async () => {
  assert.equal((await create({ ...NORTH, name: " " })).status, 400);
  assert.equal((await create({ ...NORTH, address: "" })).status, 400);
  assert.equal((await create({ ...NORTH, mapLatitude: 200 })).status, 400);
  assert.equal((await create(NORTH, customer)).status, 403);
  north = ok(await create(NORTH), 201).branch;
  assert.equal(north.status, "PENDING");
  assert.match(north.slug, /^casa-norte-/);

  const copy = await dishOf(north.id, "Seco de pollo");
  assert.equal(copy.sourceId, dish.id);
  assert.notEqual(copy.id, dish.id);
  assert.match(copy.image, new RegExp(`^/menu/items/${dish.id}/picture`), "la foto es la de la central");
  assert.equal((await api("GET", `/api${copy.image}`)).status, 200);
  assert.deepEqual([copy.variants[0].price, copy.variants[0].promoPrice], [8, 6]);
  assert.equal((await api("GET", `/api/restaurants/public/catalog/${north.slug}`)).status, 404, "sin aprobar no se ve");

  // Its own tables, register and data; nothing of the central
  const tables = ok(await at(north.id, "GET", "/api/tables/dining-areas"));
  assert.ok(JSON.stringify(tables).includes("Salón"));
  const { branches } = ok(await api("GET", "/api/branches", { token: owner.token }));
  assert.deepEqual(branches.map((b) => [b.id, b.isCentral]), [[central, true], [north.id, false]]);
  assert.equal((await api("POST", "/api/branches", { token: owner.token, restaurantId: north.id, body: { ...NORTH, name: `Casa Sur ${stamp}` } })).status, 201, "también desde una sucursal, y cuelga de la central");
});

test("GoEats la aprueba y sale con su tarjeta, su enlace y lo de la central", opts, async () => {
  const row = ok(await api("GET", "/api/restaurants", { token: admin.token })).restaurants.find((r) => r.id === north.id);
  assert.equal(row.parent.id, central);
  assert.equal(row.parent.users[0].username, owner.user.username);
  ok(await api("POST", `/api/restaurants/${north.id}/approve`, { token: admin.token, body: {} }));

  const listed = ok(await api("GET", "/api/restaurants/public/list")).restaurants.find((r) => r.id === north.id);
  assert.ok(listed, "la promoción heredada cuenta como su promoción mínima");
  assert.equal(listed.logo, PICTURE);
  const page = ok(await api("GET", `/api/restaurants/public/catalog/${north.slug}`));
  assert.equal(page.restaurant.description, "La casa de siempre");
  assert.equal(page.restaurant.address, "Av. del Norte");
  const shown = await publicDish(north.slug, "Seco de pollo");
  assert.match(shown.image, /^\/menu\/items\/\d+\/picture/);
  assert.equal(shown.variants[0].price, 6);
  // It does not start its own subscription: that is the third stage
  assert.ok(!ok(await api("GET", "/api/restaurant-plan", { token: admin.token })).restaurants.some((r) => r.id === north.id));
});

test("lo que cambia la central llega solo, menos lo que la sucursal puso suyo", opts, async () => {
  const copy = await dishOf(north.id, "Seco de pollo");
  ok(await at(central, "PUT", `/api/menu/variants/${big.id}`, { name: "Grande", price: 9 }));
  assert.equal((await dishOf(north.id, "Seco de pollo")).variants[0].price, 9);

  ok(await at(north.id, "PUT", `/api/menu/variants/${copy.variants[0].id}`, { name: "Grande", price: 10, stockLimit: 3 }));
  ok(await at(central, "PUT", `/api/menu/variants/${big.id}`, { name: "Grandota", price: 7.5, stockLimit: 50 }));
  let now = (await dishOf(north.id, "Seco de pollo")).variants[0];
  assert.deepEqual([now.name, now.price, now.ownPrice, now.stockLimit, now.promoPrice, now.source.price], ["Grandota", 10, true, 3, 6, 7.5]);
  assert.equal((await dishOf(central, "Seco de pollo")).variants[0].price, 7.5, "la central no se entera");

  // Its own promotion, and none at all, are also its own
  ok(await at(north.id, "PUT", `/api/menu/variants/${now.id}`, { price: 10, promoPrice: null, plusPromoPrice: null, promoEndsAt: null }));
  ok(await at(central, "PUT", `/api/menu/variants/${big.id}`, { price: 7.5, promoPrice: 5.5, plusPromoPrice: 5, promoEndsAt: inDays(6) }));
  now = (await dishOf(north.id, "Seco de pollo")).variants[0];
  assert.deepEqual([now.promoPrice, now.ownPromo], [null, true]);

  ok(await at(north.id, "POST", `/api/menu/variants/${now.id}/restore`, {}));
  now = (await dishOf(north.id, "Seco de pollo")).variants[0];
  assert.deepEqual([now.price, now.promoPrice, now.ownPrice, now.ownPromo, now.stockLimit], [7.5, 5.5, false, false, 3]);
});

test("ocultar en la sucursal no toca a la central, y no se muestra lo que la central ocultó", opts, async () => {
  const copy = await dishOf(north.id, "Seco de pollo");
  ok(await at(north.id, "PUT", `/api/menu/items/${copy.id}`, { isActive: false }));
  assert.equal(await publicDish(north.slug, "Seco de pollo"), undefined);
  ok(await at(central, "PUT", `/api/menu/items/${dish.id}`, { description: "Con arroz y ensalada" }));
  const still = await dishOf(north.id, "Seco de pollo");
  assert.deepEqual([still.isActive, still.hiddenHere, still.description], [false, true, "Con arroz y ensalada"]);
  ok(await at(north.id, "PUT", `/api/menu/items/${copy.id}`, { isActive: true }));
  assert.ok(await publicDish(north.slug, "Seco de pollo"));

  ok(await at(central, "PUT", `/api/menu/items/${dish.id}`, { isActive: false }));
  assert.equal((await dishOf(north.id, "Seco de pollo")).isActive, false);
  assert.equal((await at(north.id, "PUT", `/api/menu/items/${copy.id}`, { isActive: true })).status, 409);
  ok(await at(central, "PUT", `/api/menu/items/${dish.id}`, { isActive: true }));
  assert.equal((await dishOf(north.id, "Seco de pollo")).isActive, true);
});

test("la sucursal no edita ni borra lo de la central, pero crea sus platos", opts, async () => {
  const copy = await dishOf(north.id, "Seco de pollo");
  const inherited = (await menuOf(north.id)).find((c) => c.name === "Platos fuertes");
  for (const [method, path, body] of [
    ["PUT", `/api/menu/items/${copy.id}`, { name: "Otro nombre" }],
    ["DELETE", `/api/menu/items/${copy.id}`],
    ["POST", "/api/menu/variants", { menuItemId: copy.id, name: "Mini", price: 3 }],
    ["PUT", `/api/menu/variants/${copy.variants[0].id}`, { name: "Otra", price: 8 }],
    ["DELETE", `/api/menu/variants/${copy.variants[0].id}`],
    ["PUT", `/api/menu/categories/${inherited.id}`, { name: "Otra" }],
    ["DELETE", `/api/menu/categories/${inherited.id}`],
  ]) assert.equal((await at(north.id, method, path, body)).status, 409, `${method} ${path}`);

  const own = ok(await at(north.id, "POST", "/api/menu/items", { name: "Encebollado del norte", categoryId: inherited.id }), 201).menuItem;
  ok(await at(north.id, "POST", "/api/menu/variants", { menuItemId: own.id, name: "Normal", price: 4 }), 201);
  assert.ok(await publicDish(north.slug, "Encebollado del norte"));
  assert.equal(await dishOf(central, "Encebollado del norte"), undefined);
});

test("platos y categorías nuevos, movidos y borrados en la central", opts, async () => {
  const drinks = ok(await at(central, "POST", "/api/menu/categories", { name: "Bebidas" }), 201).category;
  const juice = ok(await at(central, "POST", "/api/menu/items", { name: "Jugo", categoryId: drinks.id }), 201).menuItem;
  const glass = ok(await at(central, "POST", "/api/menu/variants", { menuItemId: juice.id, name: "Vaso", price: 2 }), 201).variant;
  assert.equal((await dishOf(north.id, "Jugo")).variants[0].price, 2);

  const strong = (await menuOf(central)).find((c) => c.name === "Platos fuertes");
  ok(await at(central, "PUT", `/api/menu/items/${juice.id}`, { categoryId: strong.id }));
  const place = (await menuOf(north.id)).find((c) => c.items.some((i) => i.name === "Jugo"));
  assert.equal(place.name, "Platos fuertes");

  // Sold in the branch: the central can hide it, not delete it
  const { json } = await at(north.id, "POST", "/api/orders", { type: "TAKEOUT", customerName: "Caja", items: [{ variantId: (await dishOf(north.id, "Jugo")).variants[0].id, quantity: 1 }] });
  assert.ok(json.order, JSON.stringify(json));
  assert.equal((await at(central, "DELETE", `/api/menu/variants/${glass.id}`)).status, 409);
  assert.equal((await at(central, "DELETE", `/api/menu/items/${juice.id}`)).status, 409);

  // Never sold: it leaves everywhere. A dish of the branch inside that category stays with it
  const soda = ok(await at(central, "POST", "/api/menu/items", { name: "Cola", categoryId: drinks.id }), 201).menuItem;
  ok(await at(central, "POST", "/api/menu/variants", { menuItemId: soda.id, name: "Lata", price: 1 }), 201);
  const branchDrinks = (await menuOf(north.id)).find((c) => c.name === "Bebidas");
  ok(await at(north.id, "POST", "/api/menu/items", { name: "Horchata", categoryId: branchDrinks.id }), 201);
  ok(await at(central, "DELETE", `/api/menu/categories/${drinks.id}`));
  const after = (await menuOf(north.id)).find((c) => c.name === "Bebidas");
  assert.deepEqual([after.sourceId, after.items.map((i) => i.name)], [null, ["Horchata"]]);
});

test("cambios a la vez en la central no duplican platos en la sucursal", opts, async () => {
  const strong = (await menuOf(central)).find((c) => c.name === "Platos fuertes");
  const names = [1, 2, 3, 4, 5].map((n) => `Plato ${n}`);
  for (const res of await Promise.all(names.map((name) => at(central, "POST", "/api/menu/items", { name, categoryId: strong.id })))) ok(res, 201);
  const copied = (await menuOf(north.id)).flatMap((c) => c.items).map((i) => i.name).filter((name) => names.includes(name));
  assert.deepEqual(copied.sort(), names);
});

test("los pedidos, la caja y el tiempo real de cada local no se mezclan", opts, async () => {
  const variantId = (await publicDish(north.slug, "Seco de pollo")).variants[0].id;
  const listen = (token, restaurantId) => new Promise((resolve, reject) => {
    const socket = io(API_URL, { transports: ["websocket"], forceNew: true, reconnection: false, auth: { token, restaurantId } });
    socket.heard = [];
    socket.on("new-order", (order) => socket.heard.push(order.restaurantId));
    socket.on("connect", () => resolve(socket)).on("connect_error", reject);
  });
  const [inNorth, inCentral, outsider] = await Promise.all([listen(owner.token, north.id), listen(owner.token), listen(other.token, north.id)]);
  try {
    const placed = ok(await api("POST", `/api/restaurants/public/catalog/${north.slug}/order`, { from: "10.77.1.1", token: customer.token, body: { type: "TAKEOUT", paymentMethodString: "CASH", customerName: "Cliente", deliveryPhone: "0991234567", items: [{ variantId, quantity: 1 }] } }), 201);
    await new Promise((r) => setTimeout(r, 700));
    assert.deepEqual([inNorth.heard, inCentral.heard, outsider.heard], [[north.id], [], []]);
    assert.ok(ok(await at(north.id, "GET", "/api/orders")).orders.some((o) => o.id === placed.order.id));
    assert.ok(!ok(await at(central, "GET", "/api/orders")).orders.some((o) => o.id === placed.order.id));
    assert.equal((await at(central, "GET", `/api/orders/${placed.order.id}`)).status, 404);
  } finally {
    for (const socket of [inNorth, inCentral, outsider]) socket.disconnect();
  }
});

test("sin encargado, el pedido de la sucursal le avisa al dueño y el aviso abre ese local", { skip: opts.skip || noDb }, async () => {
  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient();
  const device = `prueba-sucursal-${stamp}`;
  const limited = (await dishOf(north.id, "Seco de pollo")).variants[0];
  ok(await at(north.id, "PUT", `/api/menu/variants/${limited.id}`, { price: limited.price, stockLimit: null }));
  try {
    ok(await api("PUT", "/api/devices/push", { token: owner.token, body: { pushToken: device } }));
    for (const [id, title] of [[north.id, new RegExp(`^${NORTH.name}: `)], [central, /^(?!Casa)/]]) {
      const slug = id === north.id ? north.slug : `casa-a-${stamp}`;
      const variantId = (await publicDish(slug, "Seco de pollo")).variants[0].id;
      const { order } = ok(await api("POST", `/api/restaurants/public/catalog/${slug}/order`, { from: "10.77.1.2", token: customer.token, body: { type: "TAKEOUT", paymentMethodString: "CASH", customerName: "Cliente", deliveryPhone: "0991234567", items: [{ variantId, quantity: 2 }] } }), 201);
      let notice = null;
      for (let i = 0; i < 80 && !notice; i++) {
        notice = await db.pushMessage.findFirst({ where: { device: { pushToken: device }, dedupeKey: { contains: `${order.id}` } } });
        if (!notice) await new Promise((r) => setTimeout(r, 100));
      }
      assert.ok(notice, `aviso del local ${id}`);
      assert.match(notice.url, new RegExp(`[?&]local=${id}$`));
      assert.match(notice.title, title);
    }
  } finally {
    await api("PUT", "/api/devices/push", { token: owner.token, body: { pushToken: null } });
    await db.$disconnect();
  }
});

test("otro dueño y el personal no entran a la sucursal de nadie", opts, async () => {
  for (const path of ["/api/menu/categories", "/api/orders", "/api/auth/staff"]) assert.equal((await at(north.id, "GET", path, undefined, other)).status, 403, path);
  assert.equal((await at(undefined, "GET", `/api/restaurants/${north.id}`, undefined, other)).status, 403);
  assert.equal((await at(undefined, "PUT", `/api/restaurants/${north.id}`, { name: "Robado" }, other)).status, 403);
  const username = `caj${stamp}`;
  ok(await at(central, "POST", "/api/auth/register-staff", { username, password: TEST_PASSWORD, name: "Cajero", role: "CAJERO" }), 201);
  const cashier = await login(username, TEST_PASSWORD);
  assert.equal((await at(north.id, "GET", "/api/orders", undefined, cashier)).status, 403);
  assert.equal((await api("GET", "/api/branches", { token: cashier.token })).status, 403);
});

test("el encargado maneja solo su sucursal", opts, async () => {
  const username = `enc${stamp}`;
  const body = { username, password: TEST_PASSWORD, name: "Encargada Norte", role: "ENCARGADO" };
  assert.equal((await at(central, "POST", "/api/auth/register-staff", body)).status, 400, "la central la maneja el dueño");
  ok(await at(north.id, "POST", "/api/auth/register-staff", body), 201);
  const boss = await login(username, TEST_PASSWORD);
  assert.deepEqual([boss.user.role, boss.user.restaurantId], ["ENCARGADO", north.id]);

  const mine = (method, path, data) => api(method, path, { token: boss.token, body: data });
  for (const path of ["/api/menu/categories?includeHidden=true", "/api/orders", "/api/auth/staff", "/api/cash/registers", "/api/promotions/mine", `/api/restaurants/${north.id}`]) ok(await mine("GET", path));
  ok(await mine("PUT", `/api/restaurants/${north.id}`, { reference: "Junto al parque" }));
  ok(await mine("POST", "/api/auth/register-staff", { username: `moz${stamp}`, password: TEST_PASSWORD, name: "Mesero", role: "MOZO" }), 201);
  assert.ok(!ok(await mine("GET", "/api/auth/staff")).staff.some((s) => s.role === "ENCARGADO"));

  assert.equal((await mine("GET", `/api/restaurants/${central}`)).status, 403);
  assert.equal((await api("GET", "/api/orders", { token: boss.token, restaurantId: central })).status, 403);
  assert.equal((await mine("GET", "/api/branches")).status, 403);
  assert.equal((await create({ ...NORTH, name: "Otra" }, boss)).status, 403);
  assert.equal((await mine("GET", "/api/restaurant-plan/mine")).status, 403);
  assert.equal((await mine("POST", "/api/auth/register-staff", { ...body, username: `enc2${stamp}` })).status, 403);
  assert.equal((await mine("GET", "/api/orders/customer/my-orders")).status, 403, "es una cuenta de trabajo");
  assert.ok(!ok(await mine("GET", "/api/auth/account-status")).identity.needed);

  const { branches } = ok(await api("GET", "/api/branches", { token: owner.token }));
  assert.deepEqual(branches.find((b) => b.id === north.id).managers, ["Encargada Norte"]);

  // The central is switched off: its branches close with it
  ok(await api("PUT", `/api/restaurants/${central}`, { token: admin.token, body: { isActive: false } }));
  assert.equal((await mine("GET", "/api/orders")).status, 401);
  assert.equal((await api("POST", "/api/auth/login", { body: { username, password: TEST_PASSWORD } })).status, 403);
  assert.equal((await api("GET", `/api/restaurants/public/catalog/${north.slug}`)).status, 404);
  ok(await api("PUT", `/api/restaurants/${central}`, { token: admin.token, body: { isActive: true } }));
  ok(await api("GET", `/api/restaurants/public/catalog/${north.slug}`));
});

test("una sucursal rechazada dice por qué y se puede volver a pedir", opts, async () => {
  const south = ok(await api("GET", "/api/branches", { token: owner.token })).branches.find((b) => b.name === `Casa Sur ${stamp}`);
  ok(await api("POST", `/api/restaurants/${south.id}/reject`, { token: admin.token, body: { reason: "La dirección no existe" } }));
  const seen = ok(await api("GET", "/api/branches", { token: owner.token })).branches.find((b) => b.id === south.id);
  assert.deepEqual([seen.status, seen.reviewNote], ["REJECTED", "La dirección no existe"]);
  assert.equal((await at(south.id, "GET", "/api/orders")).status, 403);
  ok(await at(central, "GET", "/api/orders")); // The central goes on working
  assert.equal((await api("POST", `/api/branches/${south.id}/resubmit`, { token: other.token, body: { ...NORTH } })).status, 404);
  const again = ok(await api("POST", `/api/branches/${south.id}/resubmit`, { token: owner.token, body: { ...NORTH, name: `Casa Sur ${stamp}`, address: "Av. del Sur" } })).branch;
  assert.deepEqual([again.status, again.reviewNote, again.address], ["PENDING", null, "Av. del Sur"]);
  assert.equal((await api("POST", `/api/branches/${north.id}/resubmit`, { token: owner.token, body: NORTH })).status, 409, "la aprobada no se vuelve a pedir");
});

test("el dueño no califica su sucursal", opts, async () => {
  const variantId = (await publicDish(north.slug, "Seco de pollo")).variants[0].id;
  const { order } = ok(await api("POST", `/api/restaurants/public/catalog/${north.slug}/order`, { from: "10.77.1.1", token: owner.token, body: { type: "TAKEOUT", paymentMethodString: "CASH", customerName: "Dueño", deliveryPhone: "0991234567", items: [{ variantId, quantity: 1 }] } }), 201);
  assert.equal((await api("POST", `/api/ratings/orders/${order.id}`, { token: owner.token, body: { restaurantStars: 5 } })).status, 403);
});

const listedNow = async (id) => ok(await api("GET", "/api/restaurants/public/list")).restaurants.find((r) => r.id === id);
const pageOf = async (slug) => ok(await api("GET", `/api/restaurants/public/catalog/${slug}`));
const showAs = (id, ownListing, who = owner) => api("PATCH", `/api/branches/${id}/listing`, { token: who.token, body: { ownListing } });

test("junto a la marca: la sucursal dice de quién es y la carta trae los otros locales", opts, async () => {
  const [mother, branch] = [await listedNow(central), await listedNow(north.id)];
  assert.deepEqual([mother.brandId, branch.brandId], [central, central]);
  assert.equal(branch.brandName, mother.name);
  const page = await pageOf(north.slug);
  assert.equal(page.brand.name, mother.name);
  assert.deepEqual(page.brand.places.map((p) => p.id), [central, north.id], "solo los que un cliente puede ver");
  assert.deepEqual([page.brand.places[1].mapLatitude, page.brand.places[1].slug], [NORTH.mapLatitude, north.slug]);
  assert.ok(page.maxDeliveryKm > 0);
});

test("el mismo plato se reconoce en todos los locales de la marca", opts, async () => {
  const category = ok(await at(central, "POST", "/api/menu/categories", { name: "Compartidos" }), 201).category;
  const item = ok(await at(central, "POST", "/api/menu/items", { name: "Picada", categoryId: category.id }), 201).menuItem;
  ok(await at(central, "POST", "/api/menu/variants", { menuItemId: item.id, name: "Normal", price: 20, promoPrice: 10, plusPromoPrice: 9, promoEndsAt: inDays(5) }), 201);
  const [mine, copy] = [await publicDish(ok(await api("GET", "/api/branches", { token: owner.token })).branches[0].slug, "Picada"), await publicDish(north.slug, "Picada")];
  assert.notEqual(copy.variants[0].id, mine.variants[0].id);
  assert.deepEqual([mine.variants[0].baseId, copy.variants[0].baseId], [mine.variants[0].id, mine.variants[0].id]);
});

test("el dueño la muestra como local independiente, y vuelve a unirla", opts, async () => {
  const picadas = async () => ok(await api("GET", `/api/site/promos?locales=${central},${north.id}`)).dishes.filter((d) => d.name === "Picada");
  const mother = await listedNow(central);
  const together = await picadas();
  assert.equal(together.length, 1, "una marca no repite su plato");
  assert.equal(together[0].restaurant.name, mother.name);

  assert.equal((await showAs(north.id, "si")).status, 400);
  assert.equal((await showAs(central, true)).status, 404, "la central no es una sucursal");
  assert.equal((await showAs(north.id, true, other)).status, 404);
  assert.equal((await showAs(north.id, true, customer)).status, 403);
  assert.equal(ok(await showAs(north.id, true)).branch.ownListing, true);

  const alone = await listedNow(north.id);
  assert.deepEqual([alone.brandId, alone.brandName], [north.id, null]);
  assert.equal((await pageOf(north.slug)).brand, null);
  assert.equal((await pageOf(mother.slug)).brand, null);
  assert.equal((await picadas()).length, 2);

  ok(await showAs(north.id, false));
  assert.equal((await listedNow(north.id)).brandId, central);
});

test("la carta de una mesa no ofrece otros locales", opts, async () => {
  const page = ok(await api("GET", `/api/restaurants/public/catalog/${north.slug}?tableId=1`));
  assert.equal(page.brand, null);
});
