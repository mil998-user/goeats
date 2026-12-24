import assert from "node:assert/strict";
import test from "node:test";
import { countPromoDishes, getEffectivePrice, isPromoComplete, readPromo, toSaleVariant } from "../../src/utils/promotions";
import { plusEndOf } from "../../src/utils/plus";

const now = new Date("2026-12-25T12:00:00Z");
const day = 24 * 60 * 60 * 1000;
const dish = { price: 8, promoPrice: 6.5, plusPromoPrice: 5.5, promoEndsAt: new Date(now.getTime() + day) };

test("cada cliente paga su precio: Plus, promoción o normal", () => {
  assert.equal(getEffectivePrice(dish, { isPlus: true, now }), 5.5);
  assert.equal(getEffectivePrice(dish, { isPlus: false, now }), 6.5);
  assert.equal(getEffectivePrice(dish, { now }), 6.5);
  const over = { ...dish, promoEndsAt: new Date(now.getTime() - 1) };
  assert.equal(getEffectivePrice(over, { isPlus: true, now }), 8);
  assert.equal(getEffectivePrice({ ...dish, plusPromoPrice: null }, { isPlus: true, now }), 6.5);
});

test("un precio Plus que no es menor que la promoción no se usa", () => {
  assert.equal(getEffectivePrice({ ...dish, plusPromoPrice: 7 }, { isPlus: true, now }), 6.5);
  assert.equal(getEffectivePrice({ ...dish, plusPromoPrice: 0 }, { isPlus: true, now }), 6.5);
});

test("quien no es Plus ve cuánto pagaría con Plus; quien es Plus ve su precio", () => {
  const guest = toSaleVariant({ id: 1, ...dish }, { now });
  assert.deepEqual([guest.price, guest.regularPrice, guest.plusPrice, guest.forPlus], [6.5, 8, 5.5, false]);
  const plus = toSaleVariant({ id: 1, ...dish }, { isPlus: true, now });
  assert.deepEqual([plus.price, plus.regularPrice, plus.plusPrice, plus.forPlus], [5.5, 8, null, true]);
  assert.ok(!("promoPrice" in guest) && !("plusPromoPrice" in guest));
});

test("al guardar, la promoción exige un precio Plus menor", () => {
  const end = new Date(now.getTime() + 5 * day).toISOString();
  const read = (promoPrice: unknown, plusPromoPrice: unknown) => readPromo({ promoPrice, plusPromoPrice, promoEndsAt: end }, 8, now);
  assert.deepEqual(read(6.5, 5.5), { promoPrice: 6.5, plusPromoPrice: 5.5, promoEndsAt: new Date(end) });
  for (const plus of [6.5, 7, 0, -1, "abc", null, "", undefined]) assert.ok("error" in read(6.5, plus)!, String(plus));
  assert.deepEqual(readPromo({ promoPrice: null, plusPromoPrice: null, promoEndsAt: null }, 8, now), { promoPrice: null, plusPromoPrice: null, promoEndsAt: null });
  assert.equal(readPromo({ name: "x" }, 8, now), undefined);
});

test("cuenta platos, no presentaciones, y solo promociones completas", () => {
  assert.equal(isPromoComplete(dish, now), true);
  assert.equal(isPromoComplete({ ...dish, plusPromoPrice: null }, now), false);
  assert.equal(countPromoDishes([{ menuItemId: 1, ...dish }, { menuItemId: 1, ...dish }, { menuItemId: 2, ...dish, plusPromoPrice: null }, { menuItemId: 3, ...dish }], now), 2);
});

test("renovar Plus antes de tiempo no pierde los días que quedan", () => {
  const at = (text: string) => new Date(`${text}T12:00:00Z`);
  assert.equal(plusEndOf([]), null);
  assert.deepEqual(plusEndOf([{ at: at("2026-01-10"), months: 1 }]), at("2026-02-10"));
  assert.deepEqual(plusEndOf([{ at: at("2026-01-10"), months: 1 }, { at: at("2026-02-07"), months: 1 }]), at("2026-03-10"));
  assert.deepEqual(plusEndOf([{ at: at("2026-01-10"), months: 1 }, { at: at("2026-05-01"), months: 6 }]), at("2026-11-01"));
});
