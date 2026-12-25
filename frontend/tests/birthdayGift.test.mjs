import { test } from "node:test";
import assert from "node:assert/strict";
import { getGiftProblem, giftOptions, giftPrice, readGiftRules } from "../src/utils/birthdayGift.ts";

const offer = { variantId: 1, until: "2026-12-28", birthDate: "1990-12-25", daysBefore: 3, daysAfter: 3, minOrder: 10, freeExtras: false, types: ["DELIVERY", "TAKEOUT"] };

test("dice cuánto falta para la compra mínima y en qué pedidos vale", () => {
  assert.equal(getGiftProblem(offer, 7.45, "DELIVERY"), "Agrega $2.55 en platos para llevar tu regalo.");
  assert.equal(getGiftProblem(offer, 10, "TAKEOUT"), null);
  assert.equal(getGiftProblem(offer, 50, "DINE_IN"), "Tu regalo vale en pedidos: a domicilio o retirar en el local.");
});

test("los extras salen gratis solo si el local lo decidió", () => {
  const extra = [{ group: "Sabor", name: "Especial", price: 1 }];
  const options = JSON.stringify({ groups: [{ name: "Sabor", required: true, max: 1, choices: [{ name: "Especial", price: 1 }] }] });
  assert.equal(giftPrice(offer, extra), 1);
  assert.equal(giftOptions(options, 1, false), options);
  assert.equal(giftPrice({ ...offer, freeExtras: true }, extra), 0);
  assert.equal(JSON.parse(giftOptions(options, 1, true)).groups[0].choices[0].price, 0);
});

test("sin nada guardado, el regalo está apagado", () => {
  assert.equal(readGiftRules(null).on, false);
  assert.equal(readGiftRules("roto").on, false);
  assert.equal(readGiftRules('{"on":true,"portion":4}').portion, 4);
});
