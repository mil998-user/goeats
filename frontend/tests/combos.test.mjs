import test from "node:test";
import assert from "node:assert/strict";
import { getSoldOut, hasAlcohol, includedChoices, lineKey, sentChoices } from "../src/utils/dishOptions.ts";

const part = (name, extra = {}) => ({ name, quantity: 1, soldOut: false, adultsOnly: false, ...extra });
const options = (includes, groups = []) => JSON.stringify({ includes, groups });

test("lo que el combo trae siempre se muestra, pero no se envía ni separa líneas", () => {
  const fixed = includedChoices(options([part("Popcorn"), part("Papitas", { quantity: 2 })]));
  assert.deepEqual(fixed.map((choice) => [choice.group, choice.name, choice.units]), [["Incluye", "Popcorn", 1], ["Incluye", "Papitas", 2]]);
  const chosen = [{ group: "Variedades", name: "Dorime", price: 0, units: 10 }];
  assert.deepEqual(sentChoices([...chosen, ...fixed]), [{ group: "Variedades", name: "Dorime", units: 10 }]);
  assert.equal(lineKey(7, [...chosen, ...fixed]), lineKey(7, chosen));
});

test("si se agota una parte, el combo dice cuál", () => {
  assert.equal(getSoldOut({ options: options([part("Popcorn"), part("Gyozas", { soldOut: true })]) }), "Se agotó Gyozas");
  assert.equal(getSoldOut({ options: options([part("Popcorn")]), leftToday: 0 }), "Agotado por hoy");
  assert.equal(getSoldOut({ options: options([part("Popcorn")]), leftToday: null }), null);
});

test("pide la edad por una bebida con alcohol incluida o elegida", () => {
  const drinks = [{ name: "Bebida", required: true, max: 1, choices: [{ name: "Agua", price: 0 }, { name: "Cerveza", price: 0, adultsOnly: true }] }];
  assert.equal(hasAlcohol(options([part("Cerveza", { adultsOnly: true })]), []), true);
  assert.equal(hasAlcohol(options([], drinks), [{ group: "Bebida", name: "Cerveza", price: 0 }]), true);
  assert.equal(hasAlcohol(options([], drinks), [{ group: "Bebida", name: "Agua", price: 0 }]), false);
});
