// What a kitchen that works with printed tickets still has to be told about an order (24 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { diffKitchen, ticketKind, type TicketLine } from "../../src/modules/kitchen/ticketDiff";

const line = (quantity: number, extra: Partial<TicketLine> = {}): TicketLine => ({
  variantId: 1, name: "Pizza", variant: "Familiar", quantity, comments: null, choices: null, forTable: null, ...extra,
});
const run = (told: TicketLine[], wanted: TicketLine[]) => {
  const { added, voided } = diffKitchen(told, wanted);
  return { added: added.map((l) => [l.quantity, l.comments, l.forTable]), voided: voided.map((l) => [l.quantity, l.comments, l.forTable]) };
};

test("un pedido nuevo se manda completo", () => {
  assert.deepEqual(run([], [line(2)]), { added: [[2, null, null]], voided: [] });
});
test("subir la cantidad manda solo lo que falta; bajarla anula solo lo que sobra", () => {
  assert.deepEqual(run([line(2)], [line(3)]), { added: [[1, null, null]], voided: [] });
  assert.deepEqual(run([line(2)], [line(1)]), { added: [], voided: [[1, null, null]] });
});
test("cambiar la nota de un plato anula el anterior y manda el nuevo", () => {
  assert.deepEqual(run([line(1)], [line(1, { comments: "sin cebolla" })]), { added: [[1, "sin cebolla", null]], voided: [[1, null, null]] });
});
test("otra presentación u otras opciones son otro plato", () => {
  assert.equal(diffKitchen([line(1)], [line(1, { variantId: 2 })]).added.length, 1);
  assert.equal(diffKitchen([line(1)], [line(1, { choices: "[]" })]).voided.length, 1);
});
test("cambiar solo de qué mesa es un plato no lo cocina otra vez", () => {
  assert.deepEqual(run([line(1, { forTable: "4" })], [line(1, { forTable: "5" })]), { added: [], voided: [] });
});
test("el plato nuevo lleva su propia mesa aunque haya otro igual", () => {
  assert.deepEqual(run([line(1, { forTable: "4" })], [line(1, { forTable: "5" }), line(1, { forTable: "4" })]), { added: [[1, null, "5"]], voided: [] });
});
test("las partes de un plato compartido no dejan sobras", () => {
  assert.deepEqual(run([line(1)], [line(0.333333), line(0.666667)]), { added: [], voided: [] });
  assert.deepEqual(run([line(0.333333), line(0.333333), line(0.333333)], [line(1)]), { added: [], voided: [] });
});
test("el tipo de comanda sale de lo que cambió", () => {
  assert.equal(ticketKind(true, 1, 0), "NEW");
  assert.equal(ticketKind(false, 1, 0), "ADDED");
  assert.equal(ticketKind(false, 0, 1), "VOID");
  assert.equal(ticketKind(false, 1, 1), "CHANGE");
  assert.equal(ticketKind(false, 0, 0), null);
});
