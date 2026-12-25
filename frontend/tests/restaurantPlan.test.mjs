import assert from "node:assert/strict";
import { test } from "node:test";
import { annualSaving, daysLeft, describePlan, freeText, inputDay, isFreeNow, needsNotice, newBranchText, placesText, priceParts } from "../src/utils/restaurantPlan.ts";

const now = Date.parse("2027-01-10T15:00:00Z");
const inDays = (d) => new Date(now + d * 86400000).toISOString();
const offer = (free = {}, rest = {}) => ({ monthly: { regular: 10, amount: 10 }, annual: { regular: 100, amount: 100 }, branch: { monthly: { regular: 5, amount: 5 }, annual: { regular: 50, amount: 50 } }, promo: null, graceDays: 5, free: { mode: "OPEN", until: null, months: null, ...free }, ...rest });
const plan = (data) => ({ status: "FREE", endsAt: null, pauseAt: null, creditDays: 0, ...data });

test("la web dice la etapa gratis que eligió el administrador, y nada cuando terminó", () => {
  assert.equal(freeText(offer(), now), "Gratis por lanzamiento");
  assert.equal(freeText(offer({ mode: "MONTHS", months: 1 }), now), "Tu primer mes es gratis");
  assert.equal(freeText(offer({ mode: "MONTHS", months: 3 }), now), "Tus primeros 3 meses son gratis");
  assert.match(freeText(offer({ mode: "DATE", until: "2027-04-01T04:59:59Z" }), now), /31 de marzo de 2027/);
  assert.equal(freeText(offer({ mode: "DATE", until: inDays(-1) }), now), null);
  assert.equal(isFreeNow(offer({ mode: "DATE", until: inDays(-1) }), now), false);
});
test("el ahorro del año sale de los precios de hoy y nunca es negativo", () => {
  assert.equal(annualSaving(offer()), 20);
  assert.equal(annualSaving(offer({}, { monthly: { regular: 10, amount: 5 } })), 0);
});
test("el día no se corre por la hora de Ecuador", () => {
  assert.equal(inputDay("2027-04-01T04:59:59Z"), "2027-03-31");
  assert.equal(inputDay(null), "");
  assert.equal(daysLeft(inDays(-2), now), 0);
});
test("cada estado se explica y el aviso sale solo cuando hay algo que hacer", () => {
  assert.equal(describePlan(plan({}), now).title, "Gratis");
  assert.match(describePlan(plan({ status: "PAID", endsAt: inDays(1) }), now).text, /en 1 día/);
  assert.match(describePlan(plan({ status: "OVERDUE", endsAt: inDays(-1), pauseAt: inDays(4) }), now).text, /antes del 14 de enero/);
  assert.equal(describePlan(plan({ status: "PAUSED", endsAt: inDays(-9) }), now).tone, "bad");
  assert.deepEqual([plan({}), plan({ endsAt: inDays(8) }), plan({ endsAt: inDays(6) }), plan({ status: "OVERDUE", endsAt: inDays(-1) })].map((p) => needsNotice(p, now)), [false, false, true, true]);
});
test("el dueño lee cuánto suma cada sucursal y qué pasa con su fecha antes de crearla", () => {
  assert.deepEqual([0, 1, 3].map(placesText), ["Central", "Central y 1 sucursal", "Central y 3 sucursales"]);
  assert.equal(priceParts({ amount: 10 }, { amount: 5 }, 0), null);
  assert.equal(priceParts({ amount: 10 }, { amount: 5 }, 2), "Central $10.00 + 2 sucursales a $5.00 cada una.");
  assert.match(newBranchText({ endsAt: null, withOneMore: null, offer: offer() }), /Ahora no pagas nada.*\$5\.00 al mes/);
  assert.match(newBranchText({ endsAt: inDays(30), withOneMore: inDays(20), offer: offer() }), /pasa del 9 de febrero de 2027 al 30 de enero de 2027/);
  assert.doesNotMatch(newBranchText({ endsAt: inDays(30), withOneMore: inDays(30), offer: offer() }), /pasa del/);
  assert.match(newBranchText({ endsAt: null, withOneMore: null, offer: offer({}, { branch: { monthly: { amount: 0 } } }) }), /no aumenta/);
});
