import { test } from "node:test";
import assert from "node:assert/strict";
import { choicesSignature, cleanIncludes, keepChoices, resolveChoices } from "../../src/utils/dishOptions";
import { cleanSaleRules, saleState } from "../../src/utils/saleRules";

const LUNCH = JSON.stringify({ days: [1, 2, 3, 4, 5], until: "16:00", places: [7, 8] });
const at = (iso: string) => new Date(`${iso}-05:00`); // hora de Ecuador

test("de lunes a viernes hasta las 16:00, solo en sus locales", () => {
  assert.deepEqual(saleState(LUNCH, 7, at("2026-12-23T15:59:00")), { listed: true, open: true, ended: false, label: "Disponible de lunes a viernes hasta las 16:00" });
  assert.equal(saleState(LUNCH, 7, at("2026-12-23T16:00:00")).open, false);
  assert.equal(saleState(LUNCH, 7, at("2026-12-26T12:00:00")).open, false, "sábado");
  assert.equal(saleState(LUNCH, 7, at("2026-12-25T00:10:00")).open, true, "viernes de Ecuador");
  assert.equal(saleState(LUNCH, 7, at("2026-12-27T23:50:00")).open, false, "domingo de Ecuador, lunes en el servidor");
  assert.equal(saleState(LUNCH, 9, at("2026-12-23T12:00:00")).listed, false, "otro local");
  assert.deepEqual(saleState(null, 9), { listed: true, open: true, ended: false, label: null });
});

test("con fecha de fin se vende todo ese día y después desaparece", () => {
  const raw = JSON.stringify({ endsOn: "2027-01-05" });
  assert.deepEqual(saleState(raw, 1, at("2027-01-05T23:59:00")), { listed: true, open: true, ended: false, label: "Disponible hasta el 05/01/2027" });
  assert.equal(saleState(raw, 1, at("2027-01-06T00:00:00")).listed, false);
});

test("lo que escribe el dueño: todos los días y todos los locales es no poner nada", () => {
  assert.deepEqual(cleanSaleRules({ days: [0, 1, 2, 3, 4, 5, 6], places: [1, 2], from: "" }, [1, 2]), { rules: null });
  assert.deepEqual(cleanSaleRules({ days: [6, 0], from: "10:00", until: "12:30", places: [2, 99] }, [1, 2]), { rules: JSON.stringify({ days: [6, 0], from: "10:00", until: "12:30", places: [2] }) });
  for (const bad of [{ days: [] }, { days: [8] }, { from: "9:00" }, { from: "16:00", until: "13:00" }, { endsOn: "2027-02-31" }, { places: [99] }, "x"]) assert.ok("error" in cleanSaleRules(bad, [1, 2]), JSON.stringify(bad));
});

const part = (name: string, quantity: number, more = {}) => ({ name, quantity, soldOut: false, adultsOnly: false, ...more });
const combo = (...includes: object[]) => JSON.stringify({ groups: [{ name: "Bebida", required: true, max: 1, choices: [{ name: "Cola", price: 0 }, { name: "Cerveza", price: 1, adultsOnly: true }] }], includes });
const COLA = { group: "Bebida", name: "Cola" };

test("el combo lleva lo elegido y lo fijo, y se agota con sus partes", () => {
  const { choices, extra } = resolveChoices(combo(part("Popcorn", 1), part("Papas", 2)), 1, "Festín", [COLA]);
  assert.equal(extra, 0);
  assert.deepEqual(choices.map((c) => [c.group, c.name, c.units, !!c.fixed]), [["Bebida", "Cola", undefined, false], ["Incluye", "Popcorn", 1, true], ["Incluye", "Papas", 2, true]]);
  assert.throws(() => resolveChoices(combo(part("Popcorn", 1, { soldOut: true })), 1, "Festín", [COLA]), /se agotó Popcorn/);
  assert.equal(resolveChoices(combo(), 1, "Festín", [{ group: "Bebida", name: "Cerveza" }]).choices[0].adults, true);
});

test("lo fijo no lo decide el navegador", () => {
  const { choices } = resolveChoices(combo(part("Popcorn", 1)), 1, "Festín", [COLA, { group: "Incluye", name: "Langosta", units: 9 }]);
  assert.deepEqual(choices.map((c) => c.name), ["Cola", "Popcorn"]);
  assert.equal(choicesSignature(choices), choicesSignature([COLA]));
  assert.equal(keepChoices([{ choices: JSON.stringify(choices) }], [COLA])?.choices.length, 2);
});

test("un combo mal escrito no se guarda", () => {
  assert.deepEqual(cleanIncludes([{ portion: 3, quantity: 2 }, { choice: 4, quantity: 5 }]), [{ portion: 3, quantity: 2 }, { choice: 4, quantity: 5 }]);
  for (const bad of [{}, [{ quantity: 1 }], [{ portion: 1, choice: 1, quantity: 1 }], [{ portion: 1, quantity: 0 }], [{ portion: 1, quantity: 1 }, { portion: 1, quantity: 2 }]]) assert.equal(typeof cleanIncludes(bad), "string");
});
