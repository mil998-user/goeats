// Kitchen that only works with printed tickets (24 Dec 2026): what is printed, when, and only once.
// The administrator runs it on a third restaurant, so the other files keep theirs with the kitchen screen.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { adminSession, api, configError, newCustomer, SLUG } from "./helpers.mjs";

const missing = configError || (process.env.TEST_ADMIN_USER ? false : "Falta TEST_ADMIN_USER.");
const opts = { skip: missing };
const STATION = `equipo-${Date.now()}`;
let admin, local, areaId, itemId, registerId, pizza, cola, keys;
let turn = 0;
const open = new Set();

const ok = (res, status = 200) => {
  assert.equal(res.status, status, res.text.slice(0, 300));
  return res.json;
};
const mine = (method, path, body) => api(method, `/api${path}`, { token: admin.token, restaurantId: local.id, body });
const setMode = (mode) => mine("PUT", "/printing/mode", { mode });
const option = async (extra) => ok(await mine("PUT", `/restaurants/${local.id}`, extra));
const newTable = async () => {
  const { table } = ok(await mine("POST", "/tables", { number: `K${++turn}`, capacity: 4, diningAreaId: areaId }), 201);
  keys = ok(await mine("GET", "/tables/qr-keys")).keys;
  return table;
};
const dish = (variantId, quantity = 1, extra = {}) => ({ variantId, quantity, ...extra });
const order = async (table, items, extra = {}) => {
  const body = table ? { type: "DINE_IN", tableId: table.id } : { type: "TAKEOUT" };
  const saved = ok(await mine("POST", "/orders", { ...body, customerName: `Comanda ${++turn}`, items, ...extra }), 201).order;
  open.add(saved.id);
  return saved;
};
const scan = async (table, items) => {
  const res = await api("POST", `/api/restaurants/public/catalog/${local.slug}/order`, {
    body: { type: "DINE_IN", tableId: table.id, tableKey: keys[table.id], customerName: `QR ${++turn}`, items },
  });
  assert.ok(res.status < 300, res.text);
  open.add(res.json.order.id);
  return res.json.order;
};
const edit = (id, items, extra = {}) => mine("PUT", `/orders/${id}`, { items, ...extra });
const waiting = async () => ok(await mine("GET", "/printing")).waiting;
const done = (job, body = {}) => mine("POST", `/printing/jobs/${job.id}/done`, body);
// Tickets of an order still to be printed, short: [kind, new dishes, cancelled dishes]
const short = (lines) => lines.map((l) => `${l.quantity} ${l.name}${l.comments ? ` (${l.comments})` : ""}`);
const tickets = async (id) => {
  const jobs = (await waiting()).filter((j) => j.orderId === id);
  for (const job of jobs) ok(await done(job));
  return jobs.map((j) => [j.kind, short(j.items), short(j.voided)]);
};
const cancel = (id, extra = {}) => mine("PUT", `/orders/${id}/status`, { status: "CANCELLED", cancelReason: "Prueba automática", ...extra });
const status = (id, next) => mine("PUT", `/orders/${id}/status`, { status: next });
const charge = (id, cash, extra = {}) => mine("POST", "/sales", { orderId: id, docTypeId: 1, paymentCash: cash, ...extra });
const read = async (id) => ok(await mine("GET", `/orders/${id}`)).order;
const tableStatus = async (table) => ok(await mine("GET", "/tables/dining-areas")).diningAreas.flatMap((a) => a.tables).find((t) => t.id === table.id).status;

before(async () => {
  if (missing) return;
  admin = await adminSession();
  const { restaurants } = (await api("GET", "/api/restaurants", { token: admin.token })).json;
  local = restaurants.find((r) => r.isActive && ["ACTIVE", "APPROVED"].includes(r.status) && ![SLUG, process.env.TEST_OTHER_SLUG].includes(r.slug));
  assert.ok(local, "Hace falta un tercer local activo en la base de prueba.");
  await setMode("SCREEN");
  await option({ payBeforeEating: false, autoAcceptCash: false, qrOrderingEnabled: true });
  areaId = ok(await mine("POST", "/tables/dining-areas", { name: "Salón de comandas" }), 201).diningArea.id;
  const { categories } = ok(await mine("GET", "/menu/categories"));
  itemId = ok(await mine("POST", "/menu/items", { name: "Pizza", categoryId: categories[0].id }), 201).menuItem.id;
  pizza = ok(await mine("POST", "/menu/variants", { name: "Familiar", price: 10, menuItemId: itemId }), 201).variant.id;
  cola = ok(await mine("POST", "/menu/variants", { name: "Cola", price: 2, menuItemId: itemId }), 201).variant.id;
  while (ok(await mine("GET", "/cash/sessions/active")).session) ok(await mine("POST", "/cash/sessions/close", { closeAmount: 0, force: true }));
  registerId = ok(await mine("POST", "/cash/registers", { name: "Caja de comandas" }), 201).register.id;
  ok(await mine("POST", "/cash/sessions/open", { cashRegisterId: registerId, openAmount: 0 }), 201);
});

after(async () => {
  if (missing || !local) return;
  for (const id of open) await cancel(id);
  await setMode("SCREEN");
  await option({ payBeforeEating: false });
  await mine("POST", "/cash/sessions/close", { closeAmount: 0, force: true });
  if (itemId) await mine("PUT", `/menu/items/${itemId}`, { isActive: false });
});

test("con pantalla no se imprime nada", opts, async () => {
  const saved = await order(await newTable(), [dish(pizza)]);
  assert.deepEqual(await tickets(saved.id), []);
  ok(await cancel(saved.id));
});

test("solo comandas se activa después de una prueba impresa, y manda lo que cocina tenía pendiente", opts, async () => {
  const early = await order(await newTable(), [dish(pizza, 2)]);
  const { tested } = ok(await mine("GET", "/printing"));
  if (!tested) assert.equal((await setMode("TICKETS")).status, 409);
  const { job } = ok(await mine("POST", "/printing/test"), 201);
  assert.equal(job.kind, "TEST");
  ok(await done(job));
  const res = ok(await setMode("TICKETS"));
  assert.equal(res.mode, "TICKETS");
  assert.ok(res.sent >= 1);
  assert.deepEqual(await tickets(early.id), [["NEW", ["2 Pizza"], []]]);
  assert.equal((await setMode("OTRA")).status, 400);
});

test("cada cambio de la cuenta imprime solo lo que cambió", opts, async () => {
  const table = await newTable();
  const { id } = await order(table, [dish(pizza, 2)], { comments: "Alergia al maní" });
  const [first] = (await waiting()).filter((j) => j.orderId === id);
  assert.deepEqual([first.tableName, first.note, first.type], [`Mesa ${table.number}`, "Alergia al maní", "DINE_IN"]);
  assert.ok(!("price" in first.items[0]));
  assert.deepEqual(await tickets(id), [["NEW", ["2 Pizza"], []]]);
  // The customer adds from the QR
  assert.equal((await scan(table, [dish(cola)])).id, id);
  assert.deepEqual(await tickets(id), [["ADDED", ["1 Pizza"], []]]);
  ok(await edit(id, [dish(pizza, 1), dish(cola)]));
  assert.deepEqual(await tickets(id), [["VOID", [], ["1 Pizza"]]]);
  ok(await edit(id, [dish(pizza, 1, { comments: "sin cebolla" }), dish(cola)]));
  assert.deepEqual(await tickets(id), [["CHANGE", ["1 Pizza (sin cebolla)"], ["1 Pizza"]]]);
  // Only the name: nothing to cook
  ok(await edit(id, [dish(pizza, 1, { comments: "sin cebolla" }), dish(cola)], { customerName: "Otro nombre" }));
  assert.deepEqual(await tickets(id), []);
  // A new note of the order does matter to the kitchen
  ok(await edit(id, [dish(pizza, 1, { comments: "sin cebolla" }), dish(cola)], { comments: "Alergia al camarón" }));
  assert.deepEqual(await tickets(id), [["CHANGE", [], []]]);
  ok(await cancel(id));
  assert.deepEqual((await tickets(id)).map((t) => t[0]), ["VOID"]);
});

test("dos cambios a la vez desde el QR no repiten ni pierden platos", opts, async () => {
  const table = await newTable();
  const { id } = await order(table, [dish(pizza)]);
  await tickets(id);
  await Promise.all([scan(table, [dish(cola, 1)]), scan(table, [dish(cola, 2)]), scan(table, [dish(cola, 3)])]);
  const printed = await tickets(id);
  assert.ok(printed.every(([kind, , voided]) => kind === "ADDED" && voided.length === 0), JSON.stringify(printed));
  assert.equal(printed.flatMap((t) => t[1]).reduce((sum, text) => sum + parseInt(text, 10), 0), 6);
});

test("muchos pedidos a la vez: todos se guardan y cada uno sale una vez", opts, async () => {
  const saved = await Promise.all(Array.from({ length: 8 }, (_, i) => order(null, [dish(pizza, i + 1)])));
  for (const { id } of saved) assert.equal((await tickets(id)).length, 1);
});

test("cobrar por partes no avisa nada a cocina, y lo que se pide después sale solo", opts, async () => {
  const table = await newTable();
  const { id } = await order(table, [dish(pizza, 1), dish(cola, 2)]);
  await tickets(id);
  const bill = await read(id);
  const cokes = bill.items.find((i) => i.variantId === cola);
  ok(await charge(id, 2, { split: { items: [{ id: cokes.id, quantity: 1 }] } }), 201);
  ok(await charge(id, 4, { split: { shares: 3 } }), 201);
  assert.deepEqual(await tickets(id), []);
  await scan(table, [dish(pizza)]);
  assert.deepEqual(await tickets(id), [["ADDED", ["1 Pizza"], []]]);
  ok(await charge(id, 18), 201);
  assert.deepEqual([(await read(id)).status, await tableStatus(table)], ["DELIVERED", "FREE"]);
  assert.deepEqual(await tickets(id), []);
});

test("cambiar o unir mesas avisa la mesa nueva y no repite platos", opts, async () => {
  const [a, b, c] = [await newTable(), await newTable(), await newTable()];
  const first = await order(a, [dish(pizza)]);
  const second = await order(b, [dish(cola)]);
  await tickets(first.id);
  await tickets(second.id);
  ok(await mine("POST", `/orders/${second.id}/change-table`, { newTableId: c.id }));
  const [move] = (await waiting()).filter((j) => j.orderId === second.id);
  assert.deepEqual([move.kind, move.movedFrom, move.tableName], ["MOVE", `Mesa ${b.number}`, `Mesa ${c.number}`]);
  await tickets(second.id);
  ok(await mine("POST", "/tables/join", { tableIds: [a.id, c.id], bills: "merge" }));
  assert.deepEqual(await tickets(first.id), []);
  assert.deepEqual(await tickets(second.id), [["MOVE", [], []]]);
  await scan(a, [dish(cola, 3)]);
  assert.deepEqual(await tickets(first.id), [["ADDED", ["3 Pizza"], []]]);
});

test("si se cobra antes de preparar, la comanda sale al cobrar y la mesa se libera a mano", opts, async () => {
  await option({ payBeforeEating: true });
  const table = await newTable();
  const { id } = await order(table, [dish(pizza)]);
  assert.deepEqual(await tickets(id), []);
  ok(await charge(id, 9, { discount: 1, discountReason: "Cliente frecuente" }), 201);
  const [job] = (await waiting()).filter((j) => j.orderId === id);
  assert.equal(job.note, null);
  assert.deepEqual(await tickets(id), [["NEW", ["1 Pizza"], []]]);
  assert.equal(await tableStatus(table), "OCCUPIED");
  ok(await status(id, "DELIVERED"));
  assert.equal(await tableStatus(table), "FREE");
  await option({ payBeforeEating: false });
});

test("un pedido en línea se imprime al aceptarlo; ya listo, cancelarlo no imprime nada", opts, async () => {
  const customer = await newCustomer("com");
  const res = await api("POST", `/api/restaurants/public/catalog/${local.slug}/order`, {
    token: customer.token,
    body: { type: "TAKEOUT", customerName: "En línea", deliveryPhone: "0991112233", paymentMethod: "CASH", items: [dish(pizza)] },
  });
  const { order: saved } = ok(res, 201);
  open.add(saved.id);
  assert.ok(!res.text.includes("kitchenToldJson"));
  assert.deepEqual(await tickets(saved.id), []);
  ok(await status(saved.id, "PREPARING"));
  assert.deepEqual(await tickets(saved.id), [["NEW", ["1 Pizza"], []]]);
  ok(await status(saved.id, "READY"));
  // Whoever says it is ready did not cook it
  assert.ok((await read(saved.id)).items.every((i) => !i.preparedById && !i.preparedBy));
  ok(await cancel(saved.id));
  assert.deepEqual(await tickets(saved.id), []);
});

test("al cancelar comida ya hecha no se avisa a cocina y cuenta como desperdicio", opts, async () => {
  const saved = await order(null, [dish(pizza)]);
  await tickets(saved.id);
  ok(await cancel(saved.id, { alreadyCooked: true }));
  assert.deepEqual(await tickets(saved.id), []);
  assert.ok((await read(saved.id)).items.every((i) => i.status === "READY"));
});

test("dos pestañas del equipo que imprime nunca sacan la misma comanda", opts, async () => {
  for (const job of await waiting()) await done(job);
  const saved = await order(null, [dish(pizza)]);
  assert.equal((await mine("POST", "/printing/jobs/next", { stationId: STATION })).status, 409);
  ok(await mine("PUT", "/printing/station", { stationId: STATION, name: "Tablet de caja" }));
  const both = await Promise.all([1, 2].map(() => mine("POST", "/printing/jobs/next", { stationId: STATION })));
  const got = both.map((r) => ok(r).job).filter(Boolean);
  assert.equal(got.length, 1);
  assert.equal(got[0].orderId, saved.id);
  // Someone taps "print here" while it is printing
  assert.equal((await mine("POST", `/printing/jobs/${got[0].id}/claim`)).status, 409);
  ok(await done(got[0]));
  assert.equal(ok(await mine("POST", "/printing/jobs/next", { stationId: STATION })).job, null);
  assert.equal(ok(await mine("GET", "/printing")).printer.name, "Tablet de caja");
});

test("la copia sale completa y marcada, y otro local no ve ni toca las comandas", opts, async () => {
  const saved = await order(null, [dish(pizza)]);
  await tickets(saved.id);
  const { job } = ok(await mine("POST", `/printing/orders/${saved.id}/copy`), 201);
  assert.deepEqual([job.isCopy, short(job.items)], [true, ["1 Pizza"]]);
  const { restaurants } = (await api("GET", "/api/restaurants", { token: admin.token })).json;
  const other = restaurants.find((r) => r.id !== local.id);
  const asOther = (method, path) => api(method, `/api${path}`, { token: admin.token, restaurantId: other.id });
  assert.equal((await asOther("POST", `/printing/jobs/${job.id}/done`)).status, 404);
  assert.equal((await asOther("POST", `/printing/orders/${saved.id}/copy`)).status, 404);
  assert.ok(!ok(await asOther("GET", "/printing")).waiting.some((j) => j.id === job.id));
  ok(await done(job, { told: true }));
  assert.equal((await done(job)).status, 200);
});

test("volver a la pantalla vacía la fila de impresión", opts, async () => {
  await order(null, [dish(pizza)]);
  ok(await setMode("SCREEN"));
  assert.deepEqual(await waiting(), []);
});
