import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanGroups, readGroups, resolveChoices } from "../../src/utils/dishOptions";

const BEAN = { name: "Tipo de fréjol", required: true, max: 1, choices: [{ name: "Negro", price: 0 }, { name: "Rojo", price: 0 }] };
const EXTRAS = { name: "Ingredientes", required: false, max: 2, choices: [{ name: "Tocino", price: 1.25 }, { name: "Champiñones", price: 0.5 }, { name: "Piña", price: 0 }] };
const DRINK = { name: "Bebida", required: true, max: 1, choices: [{ name: "Cola", price: 0 }], portions: [7] };
const RAW = JSON.stringify({ groups: [BEAN, EXTRAS, DRINK] });
const pick = (group: string, name: string) => ({ group, name });

test("suma el precio de los extras y guarda lo elegido en el orden de la carta", () => {
  const res = resolveChoices(RAW, 1, "Nachos", [pick("Ingredientes", "Champiñones"), pick("Tipo de fréjol", "Rojo"), pick("Ingredientes", "Tocino")]);
  assert.equal(res.extra, 1.75);
  assert.deepEqual(res.choices.map((c) => c.name), ["Rojo", "Tocino", "Champiñones"]);
});

test("pide lo obligatorio, frena lo que pasa del máximo y lo que no existe", () => {
  assert.throws(() => resolveChoices(RAW, 1, "Nachos", undefined), /Tipo de fréjol/);
  assert.throws(() => resolveChoices(RAW, 1, "Nachos", [pick("Tipo de fréjol", "Rojo"), pick("Tipo de fréjol", "Negro")]), /hasta 1/);
  assert.throws(() => resolveChoices(RAW, 1, "Nachos", [pick("Tipo de fréjol", "Verde")]), /ya no está disponible/);
  assert.throws(() => resolveChoices(RAW, 1, "Nachos", "todo"), /no son válidas/);
});

test("una opción repetida se cobra una sola vez", () => {
  const res = resolveChoices(RAW, 1, "Nachos", [pick("Tipo de fréjol", "Rojo"), pick("Ingredientes", "Tocino"), pick("Ingredientes", "Tocino")]);
  assert.equal(res.extra, 1.25);
});

test("un grupo puede valer solo para algunas porciones, por ejemplo la bebida del combo", () => {
  assert.deepEqual(readGroups(RAW, 1).map((g) => g.name), ["Tipo de fréjol", "Ingredientes"]);
  assert.deepEqual(readGroups(RAW, 7).map((g) => g.name), ["Tipo de fréjol", "Ingredientes", "Bebida"]);
});

test("un plato sin opciones sigue igual", () => {
  assert.deepEqual(resolveChoices(null, 1, "Agua", undefined), { choices: [], extra: 0 });
});

test("revisa lo que escribe el restaurante", () => {
  assert.equal(Array.isArray(cleanGroups([BEAN, EXTRAS])), true);
  assert.match(String(cleanGroups([{ ...BEAN, name: " " }])), /nombre/i);
  assert.match(String(cleanGroups([{ ...BEAN, choices: [] }])), /opci/i);
  assert.match(String(cleanGroups([{ ...BEAN, choices: [{ name: "Negro", price: -1 }] }])), /precio/i);
  assert.match(String(cleanGroups([BEAN, BEAN])), /repetid/i);
  const [group] = cleanGroups([{ ...EXTRAS, max: 50 }]) as { max: number }[];
  assert.equal(group.max, 3);
});
