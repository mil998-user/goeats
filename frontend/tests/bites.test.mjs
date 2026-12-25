import { test } from "node:test";
import assert from "node:assert/strict";
import { choiceLines, draftToGroups, getMissingGroup, groupsToDraft, lineKey, refreshChoices, sentChoices, touchChoice } from "../src/utils/dishOptions.ts";

const GROUP = { name: "Variedades", required: true, max: 3, units: 20, step: 5, unitName: "bocados", choices: [{ name: "Dorime", price: 0 }, { name: "Golden Sake", price: 1, description: "Salmón" }, { name: "Tako", price: 0, soldOut: true }] };
const pick = (name, units, price = 0) => ({ group: "Variedades", name, price, units });

test("faltan variedades hasta repartir todos los bocados", () => {
  assert.equal(getMissingGroup([GROUP], [pick("Dorime", 15)]), "Variedades");
  assert.equal(getMissingGroup([GROUP], [pick("Dorime", 15), pick("Golden Sake", 5)]), null);
});

test("el carrito guarda los bocados, con el precio de hoy, y suelta lo agotado", () => {
  const kept = refreshChoices([GROUP], [pick("Golden Sake", 10, 9), pick("Tako", 10)]);
  assert.deepEqual(kept, [pick("Golden Sake", 10, 1)]);
  assert.equal(getMissingGroup([GROUP], kept), "Variedades");
  assert.notEqual(lineKey(1, [pick("Dorime", 5)]), lineKey(1, [pick("Dorime", 10)]));
  assert.deepEqual(sentChoices(kept), [{ group: "Variedades", name: "Golden Sake", units: 10 }]);
});

test("cocina lee cuántos van de cada una", () => {
  assert.deepEqual(choiceLines([pick("Dorime", 15), pick("Golden Sake", 5), { group: "Bebida", name: "Cola", price: 0 }]), ["15 Dorime", "5 Golden Sake", "Bebida: Cola"]);
});

test("lo que escribe el dueño va y vuelve igual; una presentación vacía no pide bocados", () => {
  const saved = { name: "Variedades", required: true, max: 1, choices: [], listId: 4, step: 5, unitName: "bocados", sizes: [{ portion: 1, units: 20, max: 3 }] };
  const [draft] = groupsToDraft(JSON.stringify({ groups: [saved] }));
  assert.deepEqual(JSON.parse(JSON.stringify(draftToGroups([{ ...draft, sizes: [...draft.sizes, { portion: 2, units: "", max: "1" }] }]))), [saved]);
});

const BOX = (units, max, choices = ["Dorime", "Tako", "Oni", "Matsu", "Sake"]) => ({ name: "Rollos", required: true, different: true, max, units, step: 5, unitName: "bocados", choices: choices.map((name) => ({ name, price: 0 })) });
const touch = (group, ...names) => names.reduce((box, name) => touchChoice(group, box, { name, price: 0 }), []);
const inBox = (box) => box.map(({ name, units }) => `${units} ${name}`);

test("tocar un rollo lo pone con sus 5 bocados, y tocarlo otra vez lo quita", () => {
  assert.deepEqual(inBox(touch(BOX(15, 3), "Dorime", "Tako", "Oni")), ["5 Dorime", "5 Tako", "5 Oni"]);
  assert.deepEqual(inBox(touch(BOX(15, 3), "Dorime", "Tako", "Dorime")), ["5 Tako"]);
  assert.deepEqual(inBox(touch(BOX(15, 3), "Dorime", "Tako", "Oni", "Matsu")), ["5 Dorime", "5 Tako", "5 Oni"], "la caja está llena");
});

test("la caja de 5 cambia de rollo al tocar otro", () => {
  assert.deepEqual(inBox(touch(BOX(5, 1), "Dorime", "Tako")), ["5 Tako"]);
});

test("no está completa hasta elegir todos los rollos y repartir lo que sobra", () => {
  const small = BOX(15, 3);
  assert.equal(getMissingGroup([small], [{ group: "Rollos", name: "Dorime", price: 0, units: 15 }]), "Rollos");
  assert.equal(getMissingGroup([small], touch(small, "Dorime", "Tako", "Oni")), null);
  const big = BOX(20, 3);
  const box = touch(big, "Dorime", "Tako", "Oni");
  assert.equal(getMissingGroup([big], box), "Rollos", "sobran 5");
  assert.equal(getMissingGroup([big], box.map((roll) => (roll.name === "Oni" ? { ...roll, units: 10 } : roll))), null);
});
