import assert from "node:assert/strict";
import { test } from "node:test";
import { noticesFor, OrderNow, readState, stateOf } from "../../src/modules/push/notices";

const base: OrderNow = {
  id: 9, type: "DELIVERY", status: "PENDING", customerId: 5, deliveryDriverId: null, pickedUpAt: null, mozoId: null,
  restaurantId: 2, restaurantName: "El Artesanal", withScreen: true, table: null, cancelNote: null,
};
const order = (changes: Partial<OrderNow> = {}): OrderNow => ({ ...base, ...changes });
const run = (before: OrderNow | null, now: OrderNow) => noticesFor(before && readState(stateOf(before)), now);
const kinds = (list: ReturnType<typeof noticesFor>) => list.map((n) => `${n.audience.to}:${n.kind}`);
const minutes = (list: ReturnType<typeof noticesFor>, kind: string) => list.filter((n) => n.kind === kind).map((n) => n.afterMs / 60000);

test("un pedido nuevo insiste a los 0, 1, 3 y 5 minutos, y cada insistencia vence con la siguiente", () => {
  const list = run(null, order());
  assert.deepEqual(kinds(list), Array(4).fill("register:new-order"));
  assert.deepEqual(minutes(list, "new-order"), [0, 1, 3, 5]);
  assert.deepEqual(list.map((n) => n.ttlMs / 60000), [1, 2, 2, 10]);
  assert.equal(new Set(list.map((n) => n.key)).size, 4);
});
test("al aceptarlo se entera el cliente, y cocina si tiene pantalla", () => {
  const now = order({ status: "PREPARING" });
  assert.deepEqual(kinds(run(order(), now)), ["customer:accepted", "kitchen:cook"]);
  assert.deepEqual(kinds(run(order(), { ...now, withScreen: false })), ["customer:accepted"]);
});
test("si se acepta solo, la caja lo sabe una vez", () => {
  assert.deepEqual(kinds(run(null, order({ status: "PREPARING" }))), ["register:new-order-accepted", "customer:accepted", "kitchen:cook"]);
});
test("lo que pide el personal no le suena a la caja", () => {
  assert.deepEqual(kinds(run(null, order({ type: "TAKEOUT", customerId: null, mozoId: 3, status: "PREPARING" }))), ["kitchen:cook"]);
});
test("listo a domicilio: primero los cercanos, al minuto los demás, y a los 10 el local si nadie lo toma", () => {
  const list = run(order({ status: "PREPARING" }), order({ status: "READY" }));
  assert.deepEqual(kinds(list), ["drivers-near:offer", "drivers-online:offer", "register:no-driver"]);
  assert.deepEqual(list.map((n) => n.afterMs / 60000), [0, 1, 10]);
  assert.equal(list[0].key, list[1].key, "el cercano no lo recibe dos veces");
});
test("listo para retirar avisa al cliente; listo en la mesa, al mesero", () => {
  assert.deepEqual(kinds(run(order({ type: "TAKEOUT", status: "PREPARING" }), order({ type: "TAKEOUT", status: "READY" }))), ["customer:pick-up"]);
  const table = { type: "DINE_IN" as const, customerId: null, mozoId: 3, table: { id: 8, name: "Mesa 5" } };
  const [notice] = run(order({ ...table, status: "PREPARING" }), order({ ...table, status: "READY" }));
  assert.deepEqual([notice.audience.to, notice.audience.userId, notice.url], ["waiter", 3, "/pos?tableId=8"]);
});
test("motorizado asignado, en camino y entregado, y después la calificación", () => {
  const ready = order({ status: "READY" });
  const taken = order({ status: "DELIVERING", deliveryDriverId: 30 });
  const onWay = { ...taken, pickedUpAt: new Date() };
  assert.deepEqual(kinds(run(ready, taken)), ["customer:driver"]);
  assert.deepEqual(kinds(run(taken, onWay)), ["customer:on-the-way"]);
  const done = run(onWay, { ...onWay, status: "DELIVERED" });
  assert.deepEqual(kinds(done), ["customer:delivered", "customer:rate"]);
  assert.equal(done[1].afterMs, 15 * 60000);
});
test("si el motorizado lo suelta, se ofrece otra vez como un aviso nuevo", () => {
  const first = run(order({ status: "PREPARING" }), order({ status: "READY" }))[0];
  const again = run(order({ status: "DELIVERING", deliveryDriverId: 30 }), order({ status: "READY" }))[0];
  assert.equal(again.kind, "offer");
  assert.notEqual(first.key, again.key);
});
test("cancelado: lo sabe quien no lo canceló", () => {
  const taken = order({ status: "DELIVERING", deliveryDriverId: 30 });
  assert.deepEqual(kinds(run(taken, { ...taken, status: "CANCELLED", cancelNote: "Cancelado por GoEats: prueba" })), ["customer:cancelled", "driver:cancelled"]);
  assert.deepEqual(kinds(run(order(), order({ status: "CANCELLED", cancelNote: "Cancelado por el cliente: ya no" }))), ["register:cancelled"]);
});
test("rechazado antes de la primera revisión: el cliente igual lo sabe", () => {
  assert.deepEqual(kinds(run(null, order({ status: "CANCELLED", cancelNote: "Rechazado por el local: sin gas" }))), ["customer:cancelled"]);
  assert.deepEqual(run(null, order({ status: "CANCELLED", cancelNote: "Cancelado por el cliente: ya no" })), []);
});
test("un pedido desde la mesa avisa al mesero y a la caja", () => {
  const list = run(null, order({ type: "DINE_IN", customerId: null, table: { id: 8, name: "Mesa 5" }, status: "PREPARING" }));
  assert.deepEqual(kinds(list), ["waiter:table-order", "register:table-order", "kitchen:cook"]);
});
test("sin cambios no hay avisos", () => {
  assert.deepEqual(run(order({ status: "READY" }), order({ status: "READY" })), []);
});
test("ningún aviso lleva dirección, teléfono ni código, y cabe en la pantalla", () => {
  const states: OrderNow[] = [order(), order({ status: "PREPARING" }), order({ status: "READY" }), order({ status: "DELIVERING", deliveryDriverId: 30 }), order({ status: "DELIVERING", deliveryDriverId: 30, pickedUpAt: new Date() }), order({ status: "DELIVERED" }), order({ status: "CANCELLED", cancelNote: "Rechazado por el local: Calle 24 de Mayo 0991234567" })];
  const secret = { deliveryAddress: "Calle 24 de Mayo", deliveryPhone: "0991234567", deliveryPin: "4821", restaurantName: "Un nombre de restaurante larguísimo ".repeat(6) };
  for (const before of [null, ...states]) for (const now of states) {
    for (const notice of run(before, { ...now, ...secret } as OrderNow)) {
      assert.doesNotMatch(notice.title + notice.body + notice.url, /24 de Mayo|0991234567|4821/);
      assert.ok(notice.title.length <= 80 && notice.body.length <= 200 && notice.url.startsWith("/"));
      assert.ok(notice.key.length <= 100);
    }
  }
});
