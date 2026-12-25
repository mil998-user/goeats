import assert from "node:assert/strict";
import { test } from "node:test";
import { addPlanMonths, applyFreeRule, applyPayment, FreeRule, noticeStage, pauseMoment, planState, priceOf, RestaurantPlan, settingsError, spreadPaidTime } from "../../src/modules/restaurant-plan/planRules";

const DAY = 86400000;
const now = new Date("2027-01-10T15:00:00Z");
const inDays = (days: number) => new Date(now.getTime() + days * DAY);
const plan = (data: Partial<RestaurantPlan> = {}): RestaurantPlan => ({ planStartedAt: inDays(-100), planFreeUntil: null, planPaidUntil: null, planCreditDays: 0, planPausedAt: null, planBranches: 0, ...data });
const rule = (data: Partial<FreeRule> = {}): FreeRule => ({ mode: "OPEN", until: null, months: 3, since: null, ...data });
const prices = { restaurantMonthlyPrice: 10, restaurantAnnualPrice: 100, restaurantBranchMonthlyPrice: 5, restaurantBranchAnnualPrice: 50, restaurantPromoPercent: 0, restaurantPromoEndsAt: null as Date | null };

test("el precio usa la promoción solo mientras dura", () => {
  assert.deepEqual(priceOf(prices, "MONTHLY", now), { regular: 10, amount: 10 });
  assert.deepEqual(priceOf({ ...prices, restaurantPromoPercent: 25, restaurantPromoEndsAt: inDays(1) }, "ANNUAL", now), { regular: 100, amount: 75 });
  assert.equal(priceOf({ ...prices, restaurantPromoPercent: 25, restaurantPromoEndsAt: inDays(-1) }, "ANNUAL", now).amount, 100);
});

test("sin fecha de fin es gratis y nunca se suspende", () => {
  const state = planState(plan(), 0, inDays(5000));
  assert.deepEqual([state.status, state.endsAt, state.pauseAt], ["FREE", null, null]);
});

test("poner una fecha avisa con al menos 7 días a quien estaba gratis", () => {
  assert.deepEqual(applyFreeRule(plan(), rule({ mode: "DATE", until: inDays(60) }), now).planFreeUntil, inDays(60));
  assert.deepEqual(applyFreeRule(plan(), rule({ mode: "DATE", until: inDays(-3) }), now).planFreeUntil, inDays(7));
  // Months count from the day the rule started for whoever was already in
  assert.deepEqual(applyFreeRule(plan(), rule({ mode: "MONTHS", months: 2, since: now }), now).planFreeUntil, new Date("2027-03-10T15:00:00Z"));
  // ...and from its own approval for a new restaurant
  assert.deepEqual(applyFreeRule(plan({ planStartedAt: now }), rule({ mode: "MONTHS", months: 1, since: inDays(-90) }), now).planFreeUntil, new Date("2027-02-10T15:00:00Z"));
});

test("cambiar la etapa gratis no revive ni acorta a quien ya la terminó", () => {
  const ended = plan({ planFreeUntil: inDays(-20) });
  assert.deepEqual(applyFreeRule(ended, rule({ mode: "DATE", until: inDays(-10) }), now).planFreeUntil, inDays(-20));
  assert.deepEqual(applyFreeRule(ended, rule({ mode: "DATE", until: inDays(30) }), now).planFreeUntil, inDays(30));
});

test("lo que ya pagó un local no se pierde si se alarga la etapa gratis", () => {
  const paid = plan({ planFreeUntil: inDays(-5), planPaidUntil: inDays(40) });
  const open = applyFreeRule(paid, rule(), now);
  assert.deepEqual([open.planFreeUntil, open.planPaidUntil, open.planCreditDays], [null, null, 40]);
  const dated = applyFreeRule({ ...paid, ...open }, rule({ mode: "DATE", until: inDays(20) }), now);
  assert.deepEqual([dated.planFreeUntil, dated.planPaidUntil, dated.planCreditDays], [inDays(20), inDays(60), 0]);
});

test("pagar antes suma después de lo que queda, y suspendido empieza hoy", () => {
  assert.deepEqual(applyPayment(plan({ planFreeUntil: new Date("2027-01-31T15:00:00Z") }), { months: 1 }, now), { from: new Date("2027-01-31T15:00:00Z"), until: new Date("2027-02-28T15:00:00Z"), creditDays: 0 });
  const late = plan({ planFreeUntil: inDays(-3) });
  assert.deepEqual(applyPayment(late, { months: 1 }, now)?.from, inDays(-3));
  assert.deepEqual(applyPayment({ ...late, planPausedAt: inDays(-1) }, { months: 1 }, now)?.from, now);
  assert.deepEqual(applyPayment(late, { days: 15 }, now).until, inDays(12));
  // Very late without being suspended (its receipt was waiting): the month is never born finished
  assert.deepEqual(applyPayment(plan({ planFreeUntil: inDays(-90) }), { months: 1 }, now).from, now);
  // Paid while everything became free: kept as days
  assert.deepEqual(applyPayment(plan(), { months: 1 }, now), { from: null, until: null, creditDays: 31 });
});

test("se suspende de madrugada, pasados los días de espera", () => {
  assert.deepEqual(pauseMoment(new Date("2027-01-10T15:00:00Z"), 5), new Date("2027-01-16T10:00:00Z"));
  assert.deepEqual(pauseMoment(new Date("2027-01-10T04:59:59Z"), 0), new Date("2027-01-10T10:00:00Z"));
  const late = plan({ planFreeUntil: inDays(-1) });
  assert.equal(planState(late, 5, now).status, "OVERDUE");
  assert.equal(planState({ ...late, planPausedAt: now }, 5, now).status, "PAUSED");
  assert.equal(planState(plan({ planFreeUntil: inDays(3) }), 5, now).status, "FREE");
  assert.equal(planState(plan({ planFreeUntil: inDays(-9), planPaidUntil: inDays(3) }), 5, now).status, "PAID");
});

test("los avisos salen a los 7, 3 y 1 días, al vencer y al suspender", () => {
  const stage = (data: Partial<RestaurantPlan>) => noticeStage(planState(plan(data), 5, now), now);
  assert.equal(stage({}), null);
  assert.equal(stage({ planFreeUntil: inDays(8) }), null);
  assert.equal(stage({ planFreeUntil: inDays(6.5) }), "7");
  assert.equal(stage({ planFreeUntil: inDays(2.5) }), "3");
  assert.equal(stage({ planFreeUntil: inDays(0.5) }), "1");
  assert.equal(stage({ planFreeUntil: inDays(-1) }), "overdue");
  assert.equal(stage({ planFreeUntil: inDays(-9), planPausedAt: now }), "paused");
});

test("un mes desde el 31 termina el último día del mes siguiente", () => {
  assert.deepEqual(addPlanMonths(new Date("2027-01-31T12:00:00Z"), 1), new Date("2027-02-28T12:00:00Z"));
  assert.deepEqual(addPlanMonths(new Date("2028-02-29T12:00:00Z"), 12), new Date("2029-02-28T12:00:00Z"));
});

test("los ajustes con errores no se guardan", () => {
  const good = { monthlyPrice: 10, annualPrice: 100, branchMonthlyPrice: 5, branchAnnualPrice: 50, promoPercent: 0, promoEndsAt: null, freeMode: "OPEN", freeUntil: null, freeMonths: 3, graceDays: 5 };
  assert.equal(settingsError(good, now), null);
  for (const bad of [{ monthlyPrice: 0 }, { monthlyPrice: "10" }, { monthlyPrice: 10.005 }, { annualPrice: 121 }, { branchMonthlyPrice: -1 }, { branchAnnualPrice: undefined }, { branchAnnualPrice: 60.01 }, { promoPercent: 95 }, { promoPercent: 10 }, { promoPercent: 10, promoEndsAt: "2027-01-09" }, { freeMode: "SIEMPRE" }, { freeMode: "DATE" }, { freeMode: "DATE", freeUntil: "2027-02-31" }, { freeMode: "DATE", freeUntil: "2027-01-12" }, { freeMode: "MONTHS", freeMonths: 0 }, { graceDays: 31 }, { graceDays: 1.5 }, { monthlyPrice: 1, annualPrice: 10, promoPercent: 50, promoEndsAt: "2027-02-01" }]) {
    assert.equal(typeof settingsError({ ...good, ...bad }, now), "string", JSON.stringify(bad));
  }
  // An old date that is not being changed doesn't block the other changes
  assert.equal(settingsError({ ...good, freeMode: "DATE", freeUntil: "2026-12-31" }, now, { mode: "DATE", until: new Date("2027-01-01T04:59:59Z") }), null);
});

test("cada sucursal suma su precio, con la misma promoción", () => {
  assert.deepEqual(priceOf(prices, "MONTHLY", now, 2), { regular: 20, amount: 20 });
  assert.deepEqual(priceOf({ ...prices, restaurantBranchAnnualPrice: 33.33, restaurantPromoPercent: 10, restaurantPromoEndsAt: inDays(1) }, "ANNUAL", now, 3), { regular: 199.99, amount: 180 });
});

test("abrir o cerrar una sucursal reparte el tiempo pagado, sin perder ni regalar", () => {
  const paid = plan({ planFreeUntil: inDays(-5), planPaidUntil: inDays(30) });
  const two = spreadPaidTime(paid, 2, prices, now); // $10 a month becomes $20
  assert.deepEqual([two.planPaidUntil, two.planBranches], [inDays(15), 2]);
  assert.deepEqual(spreadPaidTime(two, 0, prices, now).planPaidUntil, inDays(30));
  // Only what was paid moves, never the free days before it
  assert.deepEqual(spreadPaidTime(plan({ planFreeUntil: inDays(10), planPaidUntil: inDays(40) }), 2, prices, now).planPaidUntil, inDays(25));
  assert.equal(spreadPaidTime(plan({ planCreditDays: 30 }), 1, prices, now).planCreditDays, 20);
  // Nothing left: nothing to share
  assert.deepEqual(spreadPaidTime(plan({ planFreeUntil: inDays(-50), planPaidUntil: inDays(-2) }), 2, prices, now).planPaidUntil, inDays(-2));
  assert.deepEqual(spreadPaidTime(paid, 4, { ...prices, restaurantBranchMonthlyPrice: 0 }, now).planPaidUntil, inDays(30));
});
