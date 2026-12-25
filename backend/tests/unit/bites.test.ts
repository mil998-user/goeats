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

// Boxes of sushi: every roll that is chosen brings its 5 bites, and only what is left over is repeated
const BOX = { ...ROLLS, name: "Rollos", different: true, sizes: [{ portion: 1, units: 5, max: 1 }, { portion: 2, units: 15, max: 3 }, { portion: 3, units: 20, max: 3 }, { portion: 4, units: 50, max: 5 }] };
const MENU = ["Dorime", "Tako", "Oni", "Matsu", "Sake"].map((name) => ({ name, price: 0 })).concat([{ name: "Golden Sake", price: 1 }]);
const box = (portion: number, rolls: Record<string, number>, menu: { name: string; price: number; soldOut?: boolean }[] = MENU) =>
  resolveChoices(expandOptions(JSON.stringify({ groups: [BOX] }), portion, new Map([[4, menu]])), portion, "Caja", Object.entries(rolls).map(([name, units]) => ({ group: "Rollos", name, units })));

test("la caja de 15 lleva 3 rollos diferentes, con 5 bocados de cada uno", () => {
  assert.equal(box(2, { Dorime: 5, Tako: 5, "Golden Sake": 5 }).extra, 1);
  assert.equal(box(1, { "Golden Sake": 5 }).extra, 1);
  for (const wrong of [{ Dorime: 15 }, { Dorime: 10, Tako: 5 }]) assert.throws(() => box(2, wrong), /elige 3 diferentes, con 5 bocados de cada elección/);
  assert.throws(() => box(2, { Dorime: 3, Tako: 4, Oni: 8 }), /de 5 en 5/);
});

test("en las cajas grandes se eligen todos y lo que sobra se repite, con un solo recargo", () => {
  assert.equal(box(3, { Dorime: 5, Tako: 5, "Golden Sake": 10 }).extra, 1);
  assert.throws(() => box(3, { Dorime: 10, Tako: 10 }), /elige 3 diferentes/);
  assert.equal(box(4, { Dorime: 10, Tako: 10, Oni: 10, Matsu: 15, Sake: 5 }).choices.length, 5);
  assert.throws(() => box(4, { Dorime: 20, Tako: 10, Oni: 10, Matsu: 10 }), /elige 5 diferentes/);
});

test("si casi todo se agotó, basta con los rollos que quedan", () => {
  const two = MENU.map((roll) => ({ ...roll, soldOut: !["Dorime", "Tako"].includes(roll.name) }));
  assert.equal(box(2, { Dorime: 10, Tako: 5 }, two).choices.length, 2);
  assert.throws(() => box(2, { Dorime: 15 }, two), /elige 2 diferentes/);
});

test("el restaurante guarda la regla solo en lo que se reparte", () => {
  const [saved] = cleanGroups([BOX]) as { different?: boolean }[];
  assert.equal(saved.different, true);
  assert.equal("different" in (cleanGroups([ROLLS]) as object[])[0], false);
  assert.equal("different" in (cleanGroups([{ name: "Bebida", required: true, max: 1, choices: [], listId: 5, different: true }]) as object[])[0], false);
});
