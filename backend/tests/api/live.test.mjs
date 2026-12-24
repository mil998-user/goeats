// Live updates: what one device changes reaches the others, and nobody hears what is not theirs.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { api, API_URL, configError, login, SLUG } from "./helpers.mjs";

// The client of the web: the API has no socket client of its own
const { io } = createRequire(new URL("../../../frontend/package.json", import.meta.url))("socket.io-client");
const OTHER = process.env.TEST_OTHER_SLUG;
const skip = configError;
const open = [];

const connect = (token) =>
  new Promise((resolve, reject) => {
    const socket = io(API_URL, { transports: ["websocket"], forceNew: true, reconnection: false, auth: token === undefined ? {} : { token } });
    open.push(socket);
    socket.topics = [];
    socket.events = [];
    socket.on("live", (data) => socket.topics.push(...data.topics));
    socket.onAny((name, data) => socket.events.push([name, data]));
    socket.on("connect", () => resolve(socket));
    socket.on("connect_error", reject);
  });
const watch = (socket, name, data) => socket.timeout(2000).emitWithAck(name, data);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const heard = async (socket, topic) => {
  for (let i = 0; i < 40; i++) {
    if (socket.topics.includes(topic)) return true;
    await wait(50);
  }
  return false;
};

let owner, other, category;
before(async () => {
  if (skip) return;
  owner = await login(process.env.TEST_OWNER_USER, process.env.TEST_OWNER_PASSWORD);
  if (process.env.TEST_OTHER_OWNER_USER) other = await login(process.env.TEST_OTHER_OWNER_USER, process.env.TEST_OTHER_OWNER_PASSWORD);
  category = (await api("GET", "/api/menu/categories", { token: owner.token })).json.categories[0];
});
after(() => open.forEach((socket) => socket.disconnect()));
const touchMenu = () => api("PUT", `/api/menu/categories/${category.id}`, { token: owner.token, body: { name: category.name } });

test("un cambio del menú llega en menos de 2 segundos al personal y a quien mira el local", { skip }, async () => {
  const staff = await connect(owner.token);
  const guest = await connect();
  const stranger = await connect();
  assert.equal(await watch(guest, "watch-restaurant", { slug: SLUG }), true);
  const res = await touchMenu();
  assert.equal(res.status, 200, res.text);
  assert.ok(await heard(staff, "menu"));
  assert.ok(await heard(guest, "menu"));
  assert.ok(!stranger.topics.includes("menu"));
});

test("otro local no recibe el cambio", { skip: skip || !process.env.TEST_OTHER_OWNER_USER }, async () => {
  const [staff, guest] = [await connect(other.token), await connect()];
  await watch(guest, "watch-restaurant", { slug: OTHER });
  // Another file may change the menu of this restaurant right now: a real leak would show up every time
  let leaked = true;
  for (let i = 0; i < 4 && leaked; i++) {
    staff.topics.length = guest.topics.length = 0;
    await touchMenu();
    await wait(500);
    leaked = staff.topics.includes("menu") || guest.topics.includes("menu");
  }
  assert.equal(leaked, false);
});

// The other files of the suite change the same restaurants at the same time: each test looks only at its topic
test("un cambio rechazado no avisa a nadie", { skip: skip || !process.env.TEST_OTHER_OWNER_USER }, async () => {
  const staff = await connect(other.token);
  const res = await api("POST", "/api/auth/register-staff", { token: other.token, body: {} });
  assert.equal(res.status, 400, res.text);
  await wait(500);
  assert.ok(!staff.topics.includes("staff"));
});

test("los cambios del local llegan a la lista pública", { skip }, async () => {
  const guest = await connect();
  assert.equal(await watch(guest, "watch-list"), true);
  const id = owner.user.restaurantId;
  const { restaurant } = (await api("GET", `/api/restaurants/${id}`, { token: owner.token })).json;
  const res = await api("PUT", `/api/restaurants/${id}`, { token: owner.token, body: { promoText: restaurant.promoText || "" } });
  assert.equal(res.status, 200, res.text);
  assert.ok(await heard(guest, "restaurants-list"));
});

test("lo interno del local no sale a la página pública", { skip }, async () => {
  const [staff, guest] = [await connect(owner.token), await connect()];
  await watch(guest, "watch-restaurant", { slug: SLUG });
  const res = await api("POST", "/api/cash/registers", { token: owner.token, body: { name: `Prueba ${Date.now()}` } });
  assert.equal(res.status, 201, res.text);
  assert.ok(await heard(staff, "registers"));
  await wait(300);
  assert.ok(guest.events.every(([name]) => name === "live"));
  assert.ok(!guest.topics.includes("registers"));
  const id = (res.json.register ?? res.json.cashRegister)?.id;
  if (id) await api("DELETE", `/api/cash/registers/${id}`, { token: owner.token });
});

test("sin cuenta: sigue solo el pedido de su mesa y con su clave", { skip }, async () => {
  const guest = await connect();
  assert.equal(await watch(guest, "watch-table-order", { slug: SLUG, orderId: 1, token: "x".repeat(32) }), false);
  assert.equal(await watch(guest, "watch-table-order", {}), false);
  assert.equal(await watch(guest, "watch-restaurant", { slug: "no-existe" }), false);
  guest.emit("join-order", 1);
  await wait(200);
  assert.equal(guest.connected, true);
});

test("una sesión inválida se rechaza: no pasa como invitado", { skip }, async () => {
  await assert.rejects(connect("clave-falsa"), /Unauthorized/);
});

test("quien tiene cuenta también sigue el local que mira", { skip: skip || !process.env.TEST_OTHER_OWNER_USER }, async () => {
  const socket = await connect(other.token);
  assert.equal(await watch(socket, "watch-restaurant", { slug: SLUG }), true);
  await touchMenu();
  assert.ok(await heard(socket, "menu"));
});

test("quien recibe el aviso de la lista ya encuentra el cambio, no la lista guardada", { skip }, async () => {
  const guest = await connect();
  await watch(guest, "watch-list");
  const id = owner.user.restaurantId;
  const before = (await api("GET", `/api/restaurants/${id}`, { token: owner.token })).json.restaurant.promoText;
  const inList = async () => (await api("GET", "/api/restaurants/public/list")).json.restaurants.find((r) => r.id === id)?.promoText;
  await inList(); // Now the answer is kept in memory
  const promoText = `Promo ${Date.now()}`;
  assert.equal((await api("PUT", `/api/restaurants/${id}`, { token: owner.token, body: { promoText } })).status, 200);
  assert.ok(await heard(guest, "restaurants-list"));
  const seen = await inList();
  await api("PUT", `/api/restaurants/${id}`, { token: owner.token, body: { promoText: before || "" } });
  assert.equal(seen, promoText);
});
