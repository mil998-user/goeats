// Subscription of a restaurant: what the server answers and how it is said. Without React, so it can be tested
const ZONE = "America/Guayaquil";
const DAY_MS = 86400000;

interface Price {
  regular: number;
  amount: number;
}
export interface PlanOffer {
  monthly: Price;
  annual: Price;
  branch: { monthly: Price; annual: Price }; // What each branch adds
  promo: { percent: number; endsAt: string } | null;
  free: { mode: "OPEN" | "DATE" | "MONTHS"; until: string | null; months: number | null };
  graceDays: number;
}
export interface PlanState {
  status: "FREE" | "PAID" | "OVERDUE" | "PAUSED";
  endsAt: string | null;
  pauseAt: string | null;
  creditDays: number;
}

export const planMoney = (value: number) => `$${value.toFixed(2)}`;
export const planDay = (iso: string) => new Date(iso).toLocaleDateString("es-EC", { timeZone: ZONE, day: "numeric", month: "long", year: "numeric" });
// For <input type="date">: the day in Ecuador
export const inputDay = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-CA", { timeZone: ZONE }) : "");

export const daysLeft = (iso: string, now: number) => Math.max(0, Math.ceil((new Date(iso).getTime() - now) / DAY_MS));
const inDays = (iso: string, now: number) => {
  const days = daysLeft(iso, now);
  return days === 0 ? "hoy" : days === 1 ? "en 1 día" : `en ${days} días`;
};
// The same for the subscription, the payments and the administrator
export const placesText = (branches: number) => (branches === 0 ? "Central" : `Central y ${branches === 1 ? "1 sucursal" : `${branches} sucursales`}`);

// How the total is made. null: there are no branches
export function priceParts(central: Price, branch: Price, branches: number): string | null {
  if (branches === 0) return null;
  return `Central ${planMoney(central.amount)} + ${branches === 1 ? "1 sucursal" : `${branches} sucursales`} a ${planMoney(branch.amount)}${branches === 1 ? "" : " cada una"}.`;
}

// What the owner should know before opening another branch
export function newBranchText(plan: { endsAt: string | null; withOneMore: string | null; offer: PlanOffer }, isNew = true): string {
  const { amount } = plan.offer.branch.monthly;
  if (amount === 0) return "Esta sucursal no aumenta tu suscripción.";
  const price = `${planMoney(amount)} al mes`;
  if (!plan.endsAt || !plan.withOneMore) return `Ahora no pagas nada. Cuando empiece el cobro, cada sucursal suma ${price} a tu suscripción.`;
  const moves = planDay(plan.withOneMore) !== planDay(plan.endsAt);
  return `Suma ${price} a tu suscripción${isNew ? ", desde que GoEats la apruebe" : ""}.${moves ? ` Lo que ya pagaste se reparte entre todos tus locales: tu fecha pasa del ${planDay(plan.endsAt)} al ${planDay(plan.withOneMore)}.` : ""}`;
}

const monthsText = (months: number) => (months === 1 ? "1 mes" : `${months} meses`);

// What a year costs less than twelve single months, with the prices of today
export const annualSaving = (offer: PlanOffer) => Math.max(0, Math.round((offer.monthly.amount * 12 - offer.annual.amount) * 100) / 100);

// Can a restaurant that registers now start free?
export const isFreeNow = (offer: PlanOffer, now: number) => offer.free.mode !== "DATE" || (!!offer.free.until && new Date(offer.free.until).getTime() > now);

// null: there is no free stage for new restaurants
export function freeText(offer: PlanOffer, now: number): string | null {
  if (!isFreeNow(offer, now)) return null;
  if (offer.free.mode === "MONTHS") return `${offer.free.months === 1 ? "Tu primer mes es" : `Tus primeros ${monthsText(offer.free.months ?? 0)} son`} gratis`;
  return offer.free.mode === "DATE" ? `Gratis hasta el ${planDay(offer.free.until!)}` : "Gratis por lanzamiento";
}

export function describePlan(plan: PlanState, now: number): { title: string; text: string; tone: "good" | "wait" | "bad" } {
  const { status, endsAt, pauseAt } = plan;
  if (!endsAt) {
    return {
      title: "Gratis",
      text: `Usas todo GoEats sin pagar. Todavía no hay fecha de fin; te avisaremos por lo menos 7 días antes.${plan.creditDays > 0 ? ` Tienes ${plan.creditDays} días pagados guardados para después.` : ""}`,
      tone: "good",
    };
  }
  if (status === "PAUSED") return { title: "Suspendido por falta de pago", text: "Los clientes no ven tu local y el sistema está cerrado para tu equipo. Tus datos están guardados. Se abre solo cuando se aprueba tu pago.", tone: "bad" };
  if (status === "OVERDUE") return { title: `Venció el ${planDay(endsAt)}`, text: pauseAt && new Date(pauseAt).getTime() > now ? `Paga antes del ${planDay(pauseAt)}, o tu local se suspende.` : "Paga ahora para que tu local no se suspenda.", tone: "bad" };
  return { title: `${status === "FREE" ? "Gratis" : "Al día"} hasta el ${planDay(endsAt)}`, text: `Termina ${inDays(endsAt, now)}. Si pagas antes, el tiempo nuevo se suma al que te queda.`, tone: daysLeft(endsAt, now) <= 7 ? "wait" : "good" };
}

// Banner of the owner: only when something has to be done soon
export const needsNotice = (plan: PlanState, now: number) => plan.status === "OVERDUE" || (!!plan.endsAt && plan.status !== "PAUSED" && daysLeft(plan.endsAt, now) <= 7);
