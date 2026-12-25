// Subscription of a restaurant: free stage, paid time and pause. Dates only, without database, so it can be tested
const DAY_MS = 24 * 60 * 60 * 1000;
export const MIN_NOTICE_DAYS = 7; // Nobody goes from free to paying with less notice than this
const PAUSE_HOUR_UTC = 10; // 5:00 in Ecuador: never in the middle of a service
export const MIN_CHARGE = 1;

export type PlanKey = "MONTHLY" | "ANNUAL";
export const RESTAURANT_PLANS: Record<PlanKey, { name: string; months: number }> = {
  MONTHLY: { name: "Restaurante mensual", months: 1 },
  ANNUAL: { name: "Restaurante anual", months: 12 },
};
export const isPlanKey = (value: unknown): value is PlanKey => value === "MONTHLY" || value === "ANNUAL";

export type FreeMode = "OPEN" | "DATE" | "MONTHS";
export interface FreeRule {
  mode: FreeMode;
  until: Date | null; // DATE: the last moment free, the same for all
  months: number; // MONTHS: for each restaurant
  since: Date | null; // MONTHS: when this rule started
}

export interface RestaurantPlan {
  planStartedAt: Date | null;
  planFreeUntil: Date | null; // null: free without an end
  planPaidUntil: Date | null;
  planCreditDays: number; // Paid days kept while everything is free
  planPausedAt: Date | null;
  planBranches: number; // Branches that share the paid time
}

interface Prices {
  restaurantMonthlyPrice: number;
  restaurantAnnualPrice: number;
  restaurantBranchMonthlyPrice: number;
  restaurantBranchAnnualPrice: number;
  restaurantPromoPercent: number;
  restaurantPromoEndsAt: Date | null;
}

const later = (a: Date, b: Date) => (a > b ? a : b);
const addDays = (date: Date, days: number) => new Date(date.getTime() + days * DAY_MS);

// The 31st plus one month is the last day of the next month, not some days after it
export function addPlanMonths(date: Date, months: number) {
  const end = new Date(date);
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  end.setUTCDate(Math.min(date.getUTCDate(), lastDay));
  return end;
}

export function isPromoOn(prices: Prices, now = new Date()) {
  return prices.restaurantPromoPercent > 0 && !!prices.restaurantPromoEndsAt && prices.restaurantPromoEndsAt > now;
}

const cents = (value: number) => Math.round(value * 100) / 100;
function withPromo(prices: Prices, regular: number, now: Date) {
  const off = isPromoOn(prices, now) ? prices.restaurantPromoPercent : 0;
  return { regular, amount: Math.round(regular * (100 - off)) / 100 };
}
export const branchPriceOf = (prices: Prices, plan: PlanKey, now = new Date()) =>
  withPromo(prices, plan === "ANNUAL" ? prices.restaurantBranchAnnualPrice : prices.restaurantBranchMonthlyPrice, now);

// The central and each of its branches. Every price is rounded on its own, so what the owner reads adds up
export function priceOf(prices: Prices, plan: PlanKey, now = new Date(), branches = 0) {
  const central = withPromo(prices, plan === "ANNUAL" ? prices.restaurantAnnualPrice : prices.restaurantMonthlyPrice, now);
  const branch = branchPriceOf(prices, plan, now);
  return { regular: cents(central.regular + branch.regular * branches), amount: cents(central.amount + branch.amount * branches) };
}

// A branch opens or closes: the money already paid stays the same, so the time left changes with the price of all the places
export function spreadPaidTime(plan: RestaurantPlan, branches: number, prices: Pick<Prices, "restaurantMonthlyPrice" | "restaurantBranchMonthlyPrice">, now = new Date()): RestaurantPlan {
  const costs = (places: number) => prices.restaurantMonthlyPrice + prices.restaurantBranchMonthlyPrice * places;
  const ratio = costs(plan.planBranches) / costs(branches);
  const start = later(now, plan.planFreeUntil ?? now);
  const planPaidUntil = plan.planPaidUntil && plan.planPaidUntil > start ? new Date(Math.round(start.getTime() + (plan.planPaidUntil.getTime() - start.getTime()) * ratio)) : plan.planPaidUntil;
  return { ...plan, planPaidUntil, planCreditDays: Math.round(plan.planCreditDays * ratio), planBranches: branches };
}

export function planEnd(plan: Pick<RestaurantPlan, "planFreeUntil" | "planPaidUntil">) {
  if (!plan.planFreeUntil) return null;
  return plan.planPaidUntil ? later(plan.planFreeUntil, plan.planPaidUntil) : plan.planFreeUntil;
}

// What changes in a restaurant when the free stage changes, or when it enters GoEats.
// Paid time always comes after the free one, so it is never lost
export function applyFreeRule(plan: RestaurantPlan, rule: FreeRule, now = new Date()) {
  const start = later(plan.planStartedAt ?? now, rule.since ?? new Date(0));
  const wanted = rule.mode === "DATE" ? rule.until : rule.mode === "MONTHS" ? addPlanMonths(start, rule.months) : null;
  const paidLeft =
    plan.planCreditDays * DAY_MS +
    (plan.planPaidUntil ? Math.max(0, plan.planPaidUntil.getTime() - later(now, plan.planFreeUntil ?? now).getTime()) : 0);
  if (!wanted) return { planFreeUntil: null, planPaidUntil: null, planCreditDays: Math.ceil(paidLeft / DAY_MS) };

  const inFree = !plan.planFreeUntil || plan.planFreeUntil > now;
  const planFreeUntil = inFree ? later(wanted, addDays(now, MIN_NOTICE_DAYS)) : wanted > now ? wanted : (plan.planFreeUntil as Date);
  return {
    planFreeUntil,
    planPaidUntil: paidLeft > 0 ? new Date(later(planFreeUntil, now).getTime() + paidLeft) : plan.planPaidUntil,
    planCreditDays: 0,
  };
}

// The time bought or given goes after what is left. The days of grace already used count, except for a paused restaurant
export function applyPayment(plan: RestaurantPlan, time: { months?: number; days?: number }, now = new Date()) {
  const add = (from: Date) => addDays(addPlanMonths(from, time.months ?? 0), time.days ?? 0);
  const end = planEnd(plan);
  if (!end) return { from: null, until: null, creditDays: plan.planCreditDays + Math.round((add(now).getTime() - now.getTime()) / DAY_MS) };
  let from = plan.planPausedAt ? later(end, now) : end;
  if (add(from) <= now) from = now;
  return { from, until: add(from), creditDays: 0 };
}

export function pauseMoment(end: Date, graceDays: number) {
  const limit = addDays(end, graceDays);
  const at = new Date(limit);
  at.setUTCHours(PAUSE_HOUR_UTC, 0, 0, 0);
  return at < limit ? addDays(at, 1) : at;
}

export type PlanStatus = "FREE" | "PAID" | "OVERDUE" | "PAUSED";
export interface PlanState {
  status: PlanStatus;
  endsAt: Date | null;
  pauseAt: Date | null;
}

export function planState(plan: RestaurantPlan, graceDays: number, now = new Date()): PlanState {
  const endsAt = planEnd(plan);
  if (!endsAt) return { status: "FREE", endsAt: null, pauseAt: null };
  const pauseAt = pauseMoment(endsAt, graceDays);
  if (plan.planPausedAt) return { status: "PAUSED", endsAt, pauseAt };
  if (endsAt <= now) return { status: "OVERDUE", endsAt, pauseAt };
  return { status: (plan.planFreeUntil as Date) > now ? "FREE" : "PAID", endsAt, pauseAt };
}

export type NoticeStage = "7" | "3" | "1" | "overdue" | "paused";
export function noticeStage(state: PlanState, now = new Date()): NoticeStage | null {
  if (!state.endsAt) return null;
  if (state.status === "PAUSED") return "paused";
  if (state.status === "OVERDUE") return "overdue";
  const days = (state.endsAt.getTime() - now.getTime()) / DAY_MS;
  return days <= 1 ? "1" : days <= 3 ? "3" : days <= MIN_NOTICE_DAYS ? "7" : null;
}

// "2027-01-31" → the last second of that day in Ecuador. null: not a real day
export function endOfDay(text: unknown) {
  if (typeof text !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const noon = new Date(`${text}T12:00:00Z`);
  if (Number.isNaN(noon.getTime()) || noon.toISOString().slice(0, 10) !== text) return null;
  return new Date(`${text}T23:59:59-05:00`);
}

const isWhole = (value: unknown, min: number, max: number) => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
const isPrice = (value: unknown, min = MIN_CHARGE) => typeof value === "number" && value >= min && value <= 10000 && Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;

// What the administrator wrote. null: it can be saved
export function settingsError(input: Record<string, unknown>, now = new Date(), before?: Pick<FreeRule, "mode" | "until">): string | null {
  const { monthlyPrice, annualPrice, branchMonthlyPrice, branchAnnualPrice, promoPercent, promoEndsAt, freeMode, freeUntil, freeMonths, graceDays } = input;
  if (!isPrice(monthlyPrice) || !isPrice(annualPrice)) return `Escribe un precio desde $${MIN_CHARGE}, con dos decimales como máximo.`;
  if ((annualPrice as number) > (monthlyPrice as number) * 12) return "El plan anual no puede costar más que 12 meses sueltos.";
  if (!isPrice(branchMonthlyPrice, 0) || !isPrice(branchAnnualPrice, 0)) return "Escribe el precio por sucursal, con dos decimales como máximo. Con 0 no se cobra.";
  if ((branchAnnualPrice as number) > (branchMonthlyPrice as number) * 12) return "El precio anual por sucursal no puede costar más que 12 meses sueltos.";
  if (!isWhole(promoPercent, 0, 90)) return "El descuento debe ser un número entero, de 0 a 90 %.";
  if ((promoPercent as number) > 0) {
    const end = endOfDay(promoEndsAt);
    if (!end || end <= now) return "Elige hasta qué día dura la promoción, desde hoy en adelante.";
    if (Math.round((monthlyPrice as number) * (100 - (promoPercent as number))) / 100 < MIN_CHARGE) return `Con ese descuento el plan mensual cuesta menos de $${MIN_CHARGE}.`;
  }
  if (freeMode === "DATE") {
    const end = endOfDay(freeUntil);
    if (!end) return "Elige hasta qué día es gratis.";
    const same = before?.mode === "DATE" && before.until?.getTime() === end.getTime();
    if (!same && end < addDays(now, MIN_NOTICE_DAYS)) return `La etapa gratis debe terminar por lo menos dentro de ${MIN_NOTICE_DAYS} días, para avisar a los locales.`;
  } else if (freeMode !== "OPEN" && freeMode !== "MONTHS") return "Elige cómo termina la etapa gratis.";
  if (!isWhole(freeMonths, 1, 24)) return "Los meses gratis deben ser un número entero, de 1 a 24.";
  if (!isWhole(graceDays, 0, 30)) return "Los días de espera deben ser un número entero, de 0 a 30.";
  return null;
}
