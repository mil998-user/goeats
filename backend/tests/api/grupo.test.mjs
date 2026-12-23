// Several tables joined for one group: one bill, dishes marked by table (23 Dec 2026).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { api, catalogVariant, configError, login, ownerSession, SLUG } from "./helpers.mjs";

const opts = { skip: configError };
const catalogPath = `/api/restaurants/public/catalog/${SLUG}`;
let owner;
let areaId;
let itemId;
let variantId;
let keys;
let turn = 0;
const orders = new Set();

const mine = (method, path, body) => api(method, `/api${path}`, { token: owner.token, body });
const newTable = async () => (await mine("POST", "/tables", { number: `G${++turn}`, capacity: 4, diningAreaId: areaId })).json.table;
const newTables = async (n) => {
  const tables = [];
  for (let i = 0; i < n; i++) tables.push(await newTable());
  keys = (await mine("GET", "/tables/qr-keys")).json.keys;
  return tables;
};
const join = (tables, extra = {}) => mine("POST", "/tables/join", { tableIds: tables.map((t) => t.id), ...extra });
const dish = (quantity, forTable) => ({ variantId, quantity, forTable });
const order = async (table, items) => {
  const res = await mine("POST", "/orders", { type: "DINE_IN", tableId: table.id, customerName: `Grupo ${++turn}`, items });
  if (res.json?.order?.id) orders.add(res.json.order.id);
  return res;
};
const scan = async (table, quantity) => {
  const res = await api("POST", `${catalogPath}/order`, {
    body: { type: "DINE_IN", tableId: table.id, tableKey: keys[table.id], customerName: `QR ${++turn}`, items: [{ variantId, quantity }] },
  });
  if (res.json?.order?.id) orders.add(res.json.order.id);
  return res;
};
const readOrder = async (id) => (await mine("GET", `/orders/${id}`)).json.order;
const openOrders = async (table) => (await mine("GET", "/orders?type=DINE_IN&active=1")).json.orders.filter((o) => o.tableId === table.id);
const readTable = async (table) =>
  (await mine("GET", "/tables/dining-areas")).json.diningAreas.flatMap((a) => a.tables).find((t) => t.id === table.id);
const cancel = (id) => mine("PUT", `/orders/${id}/status`, { status: "CANCELLED", cancelReason: "Prueba automática" });

before(async () => {
  if (configError) return;
  owner = await ownerSession();
  await catalogVariant();
  areaId = (await mine("POST", "/tables/dining-areas", { name: "Salón de grupos" })).json.diningArea.id;
  const { categories } = (await mine("GET", "/menu/categories")).json;
  itemId = (await mine("POST", "/menu/items", { name: "Plato de grupo", categoryId: categories[0].id })).json.menuItem.id;
  variantId = (await mine("POST", "/menu/variants", { name: "Unidad", price: 3, menuItemId: itemId })).json.variant.id;
});

after(async () => {
  if (configError) return;
  for (const id of orders) await cancel(id);
  const area = (await mine("GET", "/tables/dining-areas")).json.diningAreas.find((a) => a.id === areaId);
  for (const t of area?.tables ?? []) if (t.joinedTables?.length) await mine("POST", `/tables/${t.id}/separate`);
  if (areaId) assert.equal((await mine("DELETE", `/tables/dining-areas/${areaId}`)).status, 200);
  if (itemId) await mine("PUT", `/menu/items/${itemId}`, { isActive: false });
});

test("se unen varias mesas libres de una vez y quedan ocupadas; al separarlas quedan libres", opts, async () => {
  const [a, b, c] = await newTables(3);
  const res = await join([a, b, c]);
  assert.equal(res.status, 200, res.text);
  assert.equal(res.json.mainTableId, a.id);
  const main = await readTable(a);
  assert.deepEqual(main.joinedTables.map((t) => t.number), [b.number, c.number]);
  assert.deepEqual([main.status, (await readTable(b)).status, (await readTable(c)).status], ["OCCUPIED", "OCCUPIED", "OCCUPIED"]);

  assert.equal((await mine("POST", `/tables/${c.id}/separate`)).status, 200);
  assert.equal((await readTable(c)).status, "FREE");
  assert.equal((await readTable(a)).status, "OCCUPIED");
  // From the main table the whole group is undone, and with no order nothing stays occupied
  assert.equal((await mine("POST", `/tables/${a.id}/separate`)).status, 200);
  for (const t of [a, b]) assert.equal((await readTable(t)).status, "FREE");
});

test("no se unen una sola mesa, dos grupos distintos ni mesas de otro local", opts, async () => {
  const [a, b, c, d] = await newTables(4);
  assert.equal((await join([a])).status, 400);
  assert.equal((await join([a, a])).status, 400);
  assert.equal((await mine("POST", "/tables/join", {})).status, 400);
  assert.equal((await join([a, { id: 99999999 }])).status, 404);
  await join([a, b]);
  await join([c, d]);
  assert.equal((await join([a, c])).status, 400);
  if (process.env.TEST_OTHER_OWNER_USER) {
    const other = await login(process.env.TEST_OTHER_OWNER_USER, process.env.TEST_OTHER_OWNER_PASSWORD);
    const res = await api("POST", "/api/tables/join", { token: other.token, body: { tableIds: [a.id, c.id] } });
    assert.equal(res.status, 404);
  }
});

test("el grupo tiene una sola cuenta: desde otra mesa del grupo no se abre una segunda", opts, async () => {
  const [a, b] = await newTables(2);
  await join([a, b]);
  const first = await order(b, [dish(1)]);
  assert.equal(first.json.order.tableId, a.id);
  assert.deepEqual(first.json.order.table.joinedTables.map((t) => t.number), [b.number]);

  const second = await order(b, [dish(2)]);
  assert.equal(second.status, 409);
  assert.equal(second.json.code, "TABLE_HAS_BILL");
  assert.equal(second.json.orderId, first.json.order.id);
  assert.equal((await openOrders(a)).length, 1);
});

test("cada plato puede ir para una mesa del grupo, y cocina lo ve", opts, async () => {
  const [a, b, c] = await newTables(3);
  await join([a, b]);
  const { order: made } = (await order(a, [dish(1, b.number), dish(2), dish(3, c.number)])).json;
  const marks = (o) => Object.fromEntries(o.items.map((i) => [i.quantity, i.forTable]));
  assert.deepEqual(marks(made), { 1: b.number, 2: null, 3: null }); // C is not in the group

  const kitchen = (await mine("GET", "/kitchen/pending")).json.items.filter((i) => i.order.id === made.id);
  assert.equal(kitchen.find((i) => i.quantity === 1).forTable, b.number);
  assert.deepEqual(kitchen[0].order.table.joinedTables.map((t) => t.number), [b.number]);

  // Changing only whose dish it is keeps the kitchen progress
  const one = made.items.find((i) => i.quantity === 1);
  assert.equal((await mine("PUT", `/kitchen/items/${one.id}/status`, { status: "READY" })).status, 200);
  const edited = await mine("PUT", `/orders/${made.id}`, { items: [dish(1, a.number), dish(2, b.number)] });
  assert.equal(edited.status, 200, edited.text);
  assert.deepEqual(marks(edited.json.order), { 1: a.number, 2: b.number });
  assert.equal(edited.json.order.items.find((i) => i.quantity === 1).status, "READY");

  // The mark stays when the table leaves the group
  await mine("POST", `/tables/${b.id}/separate`);
  const later = await mine("PUT", `/orders/${made.id}`, { items: [dish(1, a.number), dish(2, b.number)] });
  assert.equal(marks(later.json.order)[2], b.number);
});

test("lo que se pide con el QR de una mesa del grupo queda marcado para esa mesa", opts, async () => {
  const [a, b, alone] = await newTables(3);
  await join([a, b]);
  const { order: made } = (await order(a, [dish(1)])).json;
  assert.equal((await scan(b, 2)).json.order.id, made.id);
  assert.equal((await readOrder(made.id)).items.find((i) => i.quantity === 2).forTable, b.number);
  assert.equal((await readOrder((await scan(alone, 1)).json.order.id)).items[0].forTable, null);
});

test("si dos mesas ya tienen cuenta, primero pregunta; juntas quedan en una sola", opts, async () => {
  const [a, b] = await newTables(2);
  const first = (await order(a, [dish(1)])).json.order;
  const phone = (await scan(b, 2)).json;
  const ask = await join([a, b]);
  assert.equal(ask.status, 409);
  assert.equal(ask.json.code, "BILLS");
  assert.deepEqual(ask.json.bills, [{ orderId: first.id, table: a.number, total: 3 }, { orderId: phone.order.id, table: b.number, total: 6 }]);
  assert.equal((await readTable(b)).joinedToId, null); // nothing changed yet

  assert.equal((await join([a, b], { bills: "merge" })).status, 200);
  const [bill, ...rest] = await openOrders(a);
  assert.equal(rest.length, 0);
  assert.equal(bill.id, first.id);
  assert.equal(bill.total, 9);
  assert.deepEqual(bill.items.map((i) => [i.quantity, i.forTable]).sort(), [[1, a.number], [2, b.number]]);

  // A waiter who was still writing on the emptied bill is sent to the joined one
  const late = await mine("PUT", `/orders/${phone.order.id}`, { items: [dish(2), dish(5)] });
  assert.equal(late.status, 409);
  assert.deepEqual([late.json.code, late.json.orderId], ["TABLE_HAS_BILL", first.id]);

  // The empty bill is not a cancelled order, and the phone that asked for it follows the joined one
  const all = (await mine("GET", "/orders")).json.orders.map((o) => o.id);
  assert.ok(!all.includes(phone.order.id));
  const status = (await api("GET", `${catalogPath}/order-status/${phone.order.id}?token=${phone.statusToken}`)).json.order;
  assert.equal(status.id, first.id);
  assert.equal(status.total, 9);
});

test("también se pueden dejar las cuentas separadas", opts, async () => {
  const [a, b, c] = await newTables(3);
  await order(a, [dish(1)]);
  await order(b, [dish(2)]);
  assert.equal((await join([a, b], { bills: "keep" })).status, 200);
  assert.deepEqual((await openOrders(a)).map((o) => o.total).sort(), [3, 6]);
  // Adding an empty table does not ask again
  assert.equal((await join([a, c])).status, 200);
});

test("al terminar la cuenta, todas las mesas del grupo quedan libres y separadas", opts, async () => {
  const [a, b] = await newTables(2);
  await join([a, b]);
  const { order: made } = (await order(b, [dish(1)])).json;
  assert.equal(made.tableId, a.id);
  assert.equal((await cancel(made.id)).status, 200);
  for (const t of [a, b]) {
    const now = await readTable(t);
    assert.deepEqual([now.status, now.joinedToId], ["FREE", null]);
  }
});

test("pedir y unir a la vez nunca deja un pedido en una mesa que ya es parte del grupo", opts, async () => {
  for (let i = 0; i < 5; i++) {
    const [a, b] = await newTables(2);
    const [joined, placed] = await Promise.all([join([a, b], { bills: "merge" }), order(b, [dish(1)])]);
    assert.equal(joined.status, 200, joined.text);
    assert.equal(placed.status, 201, placed.text);
    assert.equal((await openOrders(b)).length, 0);
    assert.equal((await openOrders(a)).length, 1);
  }
});
