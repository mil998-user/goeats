// Part of a table bill that one person pays (23 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { pickPart, type SplitChoice } from "../../src/modules/sales/splitBill";

type Line = { id: number; price: number; quantity: number };
const cents = (n: number) => Math.round(n * 100);
const totalOf = (lines: { price: number; quantity: number }[]) => lines.reduce((sum, l) => sum + cents(l.price * l.quantity), 0);
// What is left on the bill after someone pays
const rest = (lines: Line[], taken: { id: number; quantity: number; left: number }[]) =>
  lines.map((l) => ({ ...l, quantity: taken.find((t) => t.id === l.id)?.left ?? (taken.some((t) => t.id === l.id) ? 0 : l.quantity) })).filter((l) => l.quantity > 0);

const bill: Line[] = [{ id: 1, price: 10, quantity: 1 }, { id: 2, price: 1.5, quantity: 3 }, { id: 3, price: 3.33, quantity: 1 }, { id: 4, price: 0, quantity: 1 }];

test("platos enteros: se paga lo elegido y queda lo demás", () => {
  const part = pickPart(bill, { items: [{ id: 2, quantity: 2 }, { id: 3 }] });
  assert.ok(typeof part !== "string");
  assert.equal(part.total, 6.33);
  assert.equal(part.everything, false);
  assert.deepEqual(part.taken, [{ id: 2, quantity: 2, left: 1 }, { id: 3, quantity: 1, left: 0 }]);
});

test("partes iguales: la suma de los pagos es exacta para cualquier número de personas", () => {
  for (const people of [2, 3, 4, 7, 11, 30]) {
    let lines = bill;
    let paid = 0;
    for (let left = people; left > 0; left--) {
      const before = totalOf(lines);
      const part = pickPart(lines, { shares: left });
      assert.ok(typeof part !== "string", `${people}/${left}: ${part}`);
      assert.equal(cents(part.total), Math.round(before / left));
      assert.equal(part.everything, left === 1);
      // The dishes of the receipt add up what was charged
      assert.equal(totalOf(part.taken.map((t) => ({ price: lines.find((l) => l.id === t.id)!.price, quantity: t.quantity }))), cents(part.total));
      paid += cents(part.total);
      lines = rest(lines, part.taken);
      assert.equal(totalOf(lines), before - cents(part.total));
    }
    assert.equal(paid, totalOf(bill));
  }
});

test("un plato compartido entre tres y otro entero", () => {
  const part = pickPart(bill, { items: [{ id: 1, among: 3 }, { id: 3 }] });
  assert.ok(typeof part !== "string");
  assert.equal(part.total, 6.66);
  const [pizza] = rest(bill, part.taken);
  assert.equal(cents(pizza.price * pizza.quantity), 667);
});

test("elegir todo es pagar la cuenta entera", () => {
  const part = pickPart(bill, { items: bill.map(({ id }) => ({ id })) });
  assert.ok(typeof part !== "string");
  assert.equal(part.everything, true);
  assert.equal(part.total, 17.83);
});

test("rechaza lo que no se puede dividir", () => {
  const bad: unknown[] = [
    null, {}, { items: [] }, { shares: 0 }, { shares: 1.5 }, { shares: 31 }, { shares: 2, items: [{ id: 1 }] }, { items: [{ id: 99 }] }, { items: [{ id: 1 }, { id: 1 }] },
    { items: [{ id: 2, quantity: 4 }] }, { items: [{ id: 2, quantity: 0 }] }, { items: [{ id: 2, quantity: 1.5 }] }, { items: [{ id: 1, among: 1 }] }, { items: [{ id: 1, among: 2, quantity: 1 }] }, { items: [{ id: 4 }] },
  ];
  for (const choice of bad) assert.equal(typeof pickPart(bill, choice as SplitChoice), "string", JSON.stringify(choice));
});
