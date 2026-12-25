import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanIngredients, suppliesUsed, type ChoiceRecipe } from "../../src/utils/recipes";
import { resolveChoices } from "../../src/utils/dishOptions";

const [RICE, SALMON, BOX, OIL, COLA] = [1, 2, 3, 4, 5];
const DORIME = 10;
const GOLDEN = 11;
const SODA = 12;
const POPCORN = 20;
// Written for 10 bites; the soda for one
const choices: ChoiceRecipe[] = [
  { choiceId: DORIME, supplyId: RICE, quantity: 100, units: 10 },
  { choiceId: GOLDEN, supplyId: RICE, quantity: 100, units: 10 },
  { choiceId: GOLDEN, supplyId: SALMON, quantity: 50, units: 10 },
  { choiceId: SODA, supplyId: COLA, quantity: 1, units: 1 },
];
const portions = [{ variantId: POPCORN, supplyId: OIL, quantity: 30 }];
const line = (picked: object[], quantity = 1, own: { supplyId: number; quantity: number }[] = []) => ({ quantity, choices: JSON.stringify(picked), variant: { recipeIngredients: own } });
const used = (...items: ReturnType<typeof line>[]) => Object.fromEntries(suppliesUsed(items, portions, choices));

test("cada variedad gasta según sus bocados, y el plato suma lo suyo", () => {
  const roll = line([{ group: "Variedades", name: "Dorime", price: 0, units: 5, choice: DORIME }, { group: "Variedades", name: "Golden", price: 1, units: 10, choice: GOLDEN }], 2, [{ supplyId: BOX, quantity: 1 }]);
  assert.deepEqual(used(roll), { [BOX]: 2, [RICE]: 300, [SALMON]: 100 });
});

test("el combo gasta cada parte por su cantidad, también la variedad fija", () => {
  const combo = line([{ group: "Incluye", name: "Popcorn", price: 0, units: 2, fixed: true, portion: POPCORN }, { group: "Incluye", name: "Dorime", price: 0, units: 5, fixed: true, choice: DORIME }]);
  assert.deepEqual(used(combo), { [OIL]: 60, [RICE]: 50 });
});

test("una opción que no se reparte gasta su receta completa", () => {
  assert.deepEqual(used(line([{ group: "Bebida", name: "Cola", price: 0, choice: SODA }], 3), line([{ group: "Sabor", name: "Golden", price: 0, choice: GOLDEN }])), { [COLA]: 3, [RICE]: 100, [SALMON]: 50 });
});

test("sin receta, o un pedido de antes, no gasta nada; las cuentas separadas suman uno", () => {
  assert.deepEqual(used(line([{ group: "Variedades", name: "Dorime", price: 0, units: 5 }, { group: "Bebida", name: "Otra", price: 0, choice: 999 }])), {});
  const third = line([{ group: "Bebida", name: "Cola", price: 0, choice: SODA }], 0.333333);
  assert.equal(Math.round(used(third, third, third)[COLA] * 1000), 1000);
});

test("el pedido guarda qué opción y qué producto son, no lo que diga el navegador", () => {
  const raw = JSON.stringify({ groups: [{ name: "Bebida", required: true, max: 1, choices: [{ id: SODA, name: "Cola", price: 0 }] }], includes: [{ name: "Popcorn", quantity: 1, soldOut: false, adultsOnly: false, portion: POPCORN }] });
  const saved = resolveChoices(raw, 1, "Combo", [{ group: "Bebida", name: "Cola", choice: 999 }]).choices;
  assert.deepEqual(saved.map((c) => [c.choice, c.portion]), [[SODA, undefined], [undefined, POPCORN]]);
});

test("la receta que escribe el dueño: insumos del local, sin repetir y con cantidad", () => {
  const mine = new Set([RICE, SALMON]);
  assert.deepEqual(cleanIngredients([{ supplyId: "1", quantity: "0.0125" }, { supplyId: 2, quantity: 3 }], mine), [{ supplyId: 1, quantity: 0.0125 }, { supplyId: 2, quantity: 3 }]);
  assert.deepEqual(cleanIngredients([], mine), []);
  for (const bad of ["x", [{ supplyId: 3, quantity: 1 }], [{ supplyId: 1, quantity: 0 }], [{ supplyId: 1, quantity: -1 }], [{ supplyId: 1, quantity: "abc" }], [{ supplyId: 1, quantity: 1 }, { supplyId: 1, quantity: 2 }], [null]]) assert.equal(typeof cleanIngredients(bad, mine), "string", JSON.stringify(bad));
});
