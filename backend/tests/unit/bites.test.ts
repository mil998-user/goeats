import { test } from "node:test";
import assert from "node:assert/strict";
import { choicesSignature, cleanGroups, expandOptions, readGroups, resolveChoices } from "../../src/utils/dishOptions";

const VARIETIES = [{ name: "Dorime", price: 0 }, { name: "Maku", price: 0 }, { name: "Golden Sake", price: 1 }, { name: "California Especial", price: 1 }, { name: "Tako", price: 0, soldOut: true }];
const ROLLS = { name: "Variedades", required: true, max: 1, choices: [], listId: 4, step: 5, unitName: "bocados", sizes: [{ portion: 1, units: 5, max: 1 }, { portion: 2, units: 20, max: 3 }] };
const RAW = JSON.stringify({ removable: [], allowNotes: true, groups: [ROLLS] });
const of = (portion: number, lists = new Map([[4, VARIETIES]])) => expandOptions(RAW, portion, lists);
const pick = (name: string, units: number) => ({ group: "Variedades", name, units });
const order = (...picks: ReturnType<typeof pick>[]) => resolveChoices(of(2), 2, "20 bocados", picks);

test("reparte los bocados y cada especial suma una sola vez", () => {
  const res = order(pick("Golden Sake", 10), pick("Dorime", 5), pick("California Especial", 5));
  assert.equal(res.extra, 2);
  assert.deepEqual(res.choices.map((c) => [c.name, c.units]), [["Dorime", 5], ["Golden Sake", 10], ["California Especial", 5]]);
});

test("se puede pedir todo de una variedad", () => {
  assert.equal(order(pick("Dorime", 20)).choices[0].units, 20);
});

test("frena lo que no suma, no va de 5 en 5, pasa del máximo o se agotó", () => {
  assert.throws(() => order(pick("Dorime", 15)), /trae 20 bocados y elegiste 15/);
  assert.throws(() => order(pick("Dorime", 25)), /elegiste 25/);
  assert.throws(() => order(pick("Dorime", 13), pick("Maku", 7)), /de 5 en 5/);
  assert.throws(() => order(pick("Dorime", -5), pick("Maku", 25)), /de 5 en 5/);
  assert.throws(() => order(pick("Dorime", 5), pick("Maku", 5), pick("Golden Sake", 5), pick("California Especial", 5)), /hasta 3/);
  assert.throws(() => order(pick("Tako", 20)), /Tako se agotó/);
  assert.throws(() => order(), /Elige "Variedades"/);
  assert.throws(() => resolveChoices(of(2), 2, "20 bocados", [{ group: "Variedades", name: "Dorime" }]), /de 5 en 5/);
});

test("cada presentación tiene sus bocados y su máximo", () => {
  const [small] = readGroups(of(1), 1);
  assert.deepEqual([small.units, small.max, small.choices.length, small.listId], [5, 1, 5, undefined]);
  assert.deepEqual(readGroups(of(3), 3), [], "una presentación sin bocados no los pide");
});

test("otro reparto es otro plato", () => {
  assert.notEqual(choicesSignature([pick("Dorime", 5), pick("Maku", 15)]), choicesSignature([pick("Dorime", 15), pick("Maku", 5)]));
});

test("revisa lo que escribe el restaurante", () => {
  assert.equal(Array.isArray(cleanGroups([ROLLS])), true);
  assert.match(String(cleanGroups([{ ...ROLLS, sizes: [{ portion: 1, units: 12, max: 2 }] }])), /de 5 en 5/);
  assert.match(String(cleanGroups([{ ...ROLLS, sizes: [{ portion: 1, units: 10, max: 3 }] }])), /de 1 a 2/);
  assert.match(String(cleanGroups([{ ...ROLLS, sizes: [] }])), /cuántos bocados/);
  assert.match(String(cleanGroups([{ ...ROLLS, listId: "x" }])), /lista/);
  const [drink] = cleanGroups([{ name: "Bebida", required: true, max: 1, choices: [], listId: 5 }]) as unknown as Record<string, unknown>[];
  assert.deepEqual(drink, { name: "Bebida", required: true, max: 1, choices: [], listId: 5 });
});
