import { test } from "node:test";
import assert from "node:assert/strict";
import { countMissing, readAmount, recipeCost, recipeProblem } from "../src/utils/recipes.ts";

const row = (quantity, cost = 2) => ({ supplyId: 1, quantity, supply: { id: 1, name: "Arroz", cost } });

test("la cantidad se escribe con coma o con punto, y da el costo", () => {
  assert.deepEqual([readAmount("0,5"), readAmount(" 1.25 ")], [0.5, 1.25]);
  assert.ok(Number.isNaN(readAmount("")));
  assert.equal(recipeCost([row("0,5"), row("2", 0.25), row("")]), 1.5);
});

test("avisa lo primero que falta en la receta", () => {
  assert.equal(recipeProblem([row("1")], "5"), "");
  assert.equal(recipeProblem([], "5"), "");
  for (const bad of ["", "0", "-1", "abc"]) assert.match(recipeProblem([row(bad)], "5"), /Arroz/);
  for (const bad of ["", "0", "2.5", "501"]) assert.match(recipeProblem([row("1")], bad), /para cuántos/);
});

test("un plato hecho de variedades no cuenta como receta que falta", () => {
  const dish = (ingredients, hasParts) => ({ id: 1, name: "x", category: "y", ingredients, hasParts });
  assert.equal(countMissing({ central: null, dishes: [dish(0, true), dish(0, false), dish(2, false)], lists: [{ id: 1, name: "V", step: 5, unitName: "bocados", choices: [{ id: 1, name: "a", kind: null, ingredients: 0 }, { id: 2, name: "b", kind: null, ingredients: 1 }] }] }), 2);
});
