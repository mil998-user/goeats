import { PlatformSetting, Prisma, RestaurantStatus, Role } from "@prisma/client";
import { Server } from "socket.io";
import { prisma } from "../../config/database";
import { publishAdmin, publishRestaurant } from "../../config/live";
import { hasRealEmail } from "../../utils/validation";
import { getWebBase } from "../auth/passwordReset";
import { NotificationService } from "../notifications/notification.service";
import { NotificationEvent } from "../notifications/notification.types";
import { pushToStaff } from "../push/notices.service";
import {
  applyFreeRule, applyPayment, endOfDay, FreeMode, FreeRule, isPromoOn, NoticeStage, noticeStage, PlanKey, planEnd, PlanState, planState, priceOf, RESTAURANT_PLANS, RestaurantPlan,
} from "./planRules";

const DAY_MS = 24 * 60 * 60 * 1000;
const CHECK_EVERY_MS = 10 * 60 * 1000;
const WAIT_FOR_ORDERS_MS = DAY_MS;

export const RESTAURANT_PLAN = "RESTAURANT_PLAN";
type Db = Prisma.TransactionClient;

export const planFields = { planStartedAt: true, planFreeUntil: true, planPaidUntil: true, planCreditDays: true, planPausedAt: true } satisfies Prisma.RestaurantSelect;
// The branches go with the subscription of their central
const IN_SERVICE = { parentId: null, isActive: true, status: { in: [RestaurantStatus.APPROVED, RestaurantStatus.ACTIVE] } };

export async function getPlanSettings(db: Db = prisma): Promise<PlatformSetting> {
  return (await db.platformSetting.findUnique({ where: { id: 1 } })) ?? db.platformSetting.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
}

const ruleOf = (s: PlatformSetting): FreeRule => ({ mode: s.restaurantFreeMode as FreeMode, until: s.restaurantFreeUntil, months: s.restaurantFreeMonths, since: s.restaurantFreeSince });
const dayText = (date: Date) => date.toLocaleDateString("es-EC", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Guayaquil" });

// Prices and free stage as anybody can read them
export function offerOf(settings: PlatformSetting, now = new Date()) {
  return {
    monthly: priceOf(settings, "MONTHLY", now),
    annual: priceOf(settings, "ANNUAL", now),
    promo: isPromoOn(settings, now) ? { percent: settings.restaurantPromoPercent, endsAt: settings.restaurantPromoEndsAt } : null,
    free: {
      mode: settings.restaurantFreeMode,
      until: settings.restaurantFreeMode === "DATE" ? settings.restaurantFreeUntil : null,
      months: settings.restaurantFreeMode === "MONTHS" ? settings.restaurantFreeMonths : null,
    },
    graceDays: settings.restaurantGraceDays,
  };
}

// Two changes of the same restaurant never read the same dates: the locking read brings the last ones saved
async function lockPlan(tx: Db, restaurantId: number): Promise<RestaurantPlan | null> {
  const [plan] = await tx.$queryRaw<RestaurantPlan[]>`SELECT planStartedAt, planFreeUntil, planPaidUntil, planCreditDays, planPausedAt FROM Restaurant WHERE id = ${restaurantId} FOR UPDATE`;
  return plan ?? null;
}

function announcePlan(io: Server | null | undefined, restaurantId: number) {
  publishRestaurant(io, restaurantId, "restaurant");
  // Its branches are suspended and open with it
  prisma.restaurant.findMany({ where: { parentId: restaurantId }, select: { id: true } })
    .then((branches) => branches.forEach(({ id }) => publishRestaurant(io, id, "restaurant")))
    .catch((error) => console.error("[Plan] Could not tell the branches:", error));
  publishAdmin(io, "accounts");
}

// The free stage starts the day the restaurant enters GoEats, only once
export async function startRestaurantPlan(restaurantId: number, now = new Date()) {
  await prisma.$transaction(async (tx) => {
    const plan = await lockPlan(tx, restaurantId);
    if (!plan || plan.planStartedAt || (await tx.restaurant.count({ where: { id: restaurantId, parentId: { not: null } } }))) return;
    const rule = ruleOf(await getPlanSettings(tx));
    await tx.restaurant.update({ where: { id: restaurantId }, data: { planStartedAt: now, ...applyFreeRule({ ...plan, planStartedAt: now }, rule, now) } });
  });
}

// Gives the time of an approved payment, or days as a gift, and opens the restaurant again
export async function grantPlanTime(tx: Db, order: { id: number; restaurantId: number | null; planName: string }, days?: number, now = new Date()) {
  const plan = order.restaurantId ? await lockPlan(tx, order.restaurantId) : null;
  if (!order.restaurantId || !plan) throw new Error(`The payment ${order.id} has no restaurant`);
  const months = Object.values(RESTAURANT_PLANS).find((p) => p.name === order.planName)?.months;
  if (!days && !months) throw new Error(`Unknown plan: ${order.planName}`);
  const { from, until, creditDays } = applyPayment(plan, days ? { days } : { months }, now);
  await tx.restaurant.update({
    where: { id: order.restaurantId },
    data: { planPaidUntil: until, planCreditDays: creditDays, ...(!until || until > now ? { planPausedAt: null } : {}) },
  });
  await tx.saaSOrder.update({ where: { id: order.id }, data: { coversFrom: from, coversUntil: until } });
}

export function afterPlanPayment(io: Server | null | undefined, order: { id: number; restaurantId: number | null }, approved: boolean) {
  if (!order.restaurantId) return;
  announcePlan(io, order.restaurantId);
  pushToStaff(order.restaurantId, [Role.RESTAURANT_OWNER], {
    kind: "plan",
    key: `plan-payment:${order.id}:${approved ? "ok" : "no"}`,
    title: approved ? "Pago aprobado" : "Pago rechazado",
    body: approved ? "La suscripción de tu local está al día." : "Revisa tu comprobante y envía el pago otra vez.",
    url: "/settings?tab=suscripcion",
    ttlMs: DAY_MS,
  });
}

export async function giftDays(io: Server | null | undefined, adminId: number, restaurantId: number, days: number) {
  await prisma.$transaction(async (tx) => {
    const order = await tx.saaSOrder.create({
      data: { userId: adminId, type: RESTAURANT_PLAN, restaurantId, planName: days === 1 ? "1 día de regalo" : `${days} días de regalo`, amount: 0, paymentMethod: "GIFT", status: "APPROVED" },
    });
    await grantPlanTime(tx, order, days);
  });
  announcePlan(io, restaurantId);
}

interface SettingsInput {
  monthlyPrice: number;
  annualPrice: number;
  promoPercent: number;
  promoEndsAt: string | null;
  freeMode: FreeMode;
  freeUntil: string | null;
  freeMonths: number;
  graceDays: number;
}

export async function savePlanSettings(io: Server | null | undefined, input: SettingsInput, now = new Date()) {
  await getPlanSettings(); // The row exists
  const changed = await prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM PlatformSetting WHERE id = 1 FOR UPDATE`;
      const before = await tx.platformSetting.findUniqueOrThrow({ where: { id: 1 } });
      const until = input.freeMode === "DATE" ? endOfDay(input.freeUntil) : null;
      const ruleChanged =
        input.freeMode !== before.restaurantFreeMode ||
        until?.getTime() !== before.restaurantFreeUntil?.getTime() ||
        (input.freeMode === "MONTHS" && input.freeMonths !== before.restaurantFreeMonths);
      const since = input.freeMode !== "MONTHS" ? null : before.restaurantFreeMode === "MONTHS" ? before.restaurantFreeSince : now;
      const settings = await tx.platformSetting.update({
        where: { id: 1 },
        data: {
          restaurantMonthlyPrice: input.monthlyPrice,
          restaurantAnnualPrice: input.annualPrice,
          restaurantPromoPercent: input.promoPercent,
          restaurantPromoEndsAt: input.promoPercent > 0 ? endOfDay(input.promoEndsAt) : null,
          restaurantFreeMode: input.freeMode,
          restaurantFreeUntil: until,
          restaurantFreeMonths: input.freeMonths,
          restaurantFreeSince: since,
          restaurantGraceDays: input.graceDays,
        },
      });
      if (!ruleChanged) return [];
      const ids = await tx.restaurant.findMany({ where: { planStartedAt: { not: null } }, select: { id: true }, orderBy: { id: "asc" } });
      for (const { id } of ids) {
        const plan = (await lockPlan(tx, id)) as RestaurantPlan;
        const next = applyFreeRule(plan, ruleOf(settings), now);
        const end = planEnd(next);
        await tx.restaurant.update({ where: { id }, data: { ...next, ...(!end || end > now ? { planPausedAt: null } : {}) } });
      }
      return ids.map(({ id }) => id);
    },
    { timeout: 60000 }
  );
  changed.forEach((id) => announcePlan(io, id));
  await reviewPlans(io, now);
}

// A receipt or a card payment that GoEats has not answered yet is not the fault of the owner
const isAnswerPending = async (restaurantId: number) =>
  (await prisma.saaSOrder.count({ where: { restaurantId, type: RESTAURANT_PLAN, status: "PENDING" } })) +
    (await prisma.paymentIntent.count({ where: { restaurantId, type: RESTAURANT_PLAN, status: "CONFIRMING" } })) > 0;
const hasOrdersNow = async (restaurantId: number, now: Date) =>
  (await prisma.order.count({ where: { restaurantId, status: { notIn: ["DELIVERED", "CANCELLED"] }, createdAt: { gt: new Date(now.getTime() - DAY_MS) } } })) > 0;

const NOTICE: Record<NoticeStage, (state: PlanState) => [string, string]> = {
  "7": (s) => ["Tu suscripción termina pronto", `Está al día hasta el ${dayText(s.endsAt as Date)}. Puedes pagarla desde ahora; el tiempo nuevo se suma al que te queda.`],
  "3": (s) => ["Tu suscripción termina en 3 días", `Está al día hasta el ${dayText(s.endsAt as Date)}. Paga antes para que tu local siga abierto en GoEats.`],
  "1": (s) => ["Tu suscripción termina mañana", `Está al día hasta el ${dayText(s.endsAt as Date)}. Paga hoy para que tu local siga abierto en GoEats.`],
  overdue: (s) => ["Tu suscripción está vencida", `Si no pagas, tu local se suspende el ${dayText(s.pauseAt as Date)}.`],
  paused: () => ["Tu local está suspendido", "Los clientes no lo ven y no puedes usar el sistema. Tus datos están guardados. Se activa apenas se apruebe tu pago."],
};

// Each notice goes out once for each date, to the phone and by e-mail
async function tellOwner(restaurant: { id: number; name: string }, state: PlanState, now: Date) {
  const stage = noticeStage(state, now);
  if (!stage) return;
  const [title, text] = NOTICE[stage](state);
  const key = `plan:${restaurant.id}:${stage}:${(state.endsAt as Date).getTime()}`;
  pushToStaff(restaurant.id, [Role.RESTAURANT_OWNER], { kind: "plan", key, title, body: text, url: "/settings?tab=suscripcion", ttlMs: DAY_MS });
  if (!NotificationService.isEmailReady()) return;
  const owner = await prisma.user.findFirst({ where: { restaurantId: restaurant.id, role: Role.RESTAURANT_OWNER, isActive: true }, select: { id: true, name: true, email: true } });
  if (!owner || !hasRealEmail(owner.email)) return;
  await NotificationService.dispatch({
    recipient: { email: owner.email, name: owner.name, userId: owner.id },
    event: NotificationEvent.RESTAURANT_PLAN_NOTICE,
    eventId: key,
    data: { title, text, restaurantName: restaurant.name, appUrl: `${getWebBase(process.env) ?? ""}/settings?tab=suscripcion` },
  });
}

// Starts, warns, suspends and opens again. It can run at any moment: it only looks at the dates
export async function reviewPlans(io: Server | null | undefined, now = new Date()) {
  const settings = await getPlanSettings();
  const restaurants = await prisma.restaurant.findMany({ where: IN_SERVICE, select: { id: true, name: true, ...planFields } });
  for (const restaurant of restaurants) {
    try {
      if (!restaurant.planStartedAt) {
        await startRestaurantPlan(restaurant.id, now);
        continue;
      }
      const state = planState({ ...restaurant, planPausedAt: null }, settings.restaurantGraceDays, now);
      const due = !!state.pauseAt && state.pauseAt <= now;
      // Only if nobody paid between the reading and this line
      const same = { id: restaurant.id, planFreeUntil: restaurant.planFreeUntil, planPaidUntil: restaurant.planPaidUntil };
      let planPausedAt = restaurant.planPausedAt;
      if (planPausedAt && !due) {
        const { count } = await prisma.restaurant.updateMany({ where: { ...same, planPausedAt: { not: null } }, data: { planPausedAt: null } });
        if (count > 0) announcePlan(io, restaurant.id);
        planPausedAt = null;
      } else if (!planPausedAt && due) {
        const waits = now.getTime() - (state.pauseAt as Date).getTime() < WAIT_FOR_ORDERS_MS && (await hasOrdersNow(restaurant.id, now));
        if (!waits && !(await isAnswerPending(restaurant.id))) {
          const { count } = await prisma.restaurant.updateMany({ where: { ...same, planPausedAt: null }, data: { planPausedAt: now } });
          if (count === 0) continue;
          announcePlan(io, restaurant.id);
          planPausedAt = now;
        }
      }
      await tellOwner(restaurant, planState({ ...restaurant, planPausedAt }, settings.restaurantGraceDays, now), now);
    } catch (error) {
      console.error(`[Plan] Could not review the restaurant ${restaurant.id}:`, error);
    }
  }
}

export function startPlanWatcher(io: Server) {
  let busy = false;
  const run = async () => {
    if (busy) return;
    busy = true;
    try {
      await reviewPlans(io);
    } catch (error) {
      console.error("[Plan] Could not review the subscriptions:", error);
    } finally {
      busy = false;
    }
  };
  void run();
  const timer = setInterval(run, CHECK_EVERY_MS);
  timer.unref();
  return timer;
}

export async function getMyPlan(restaurantId: number, now = new Date()) {
  const [settings, restaurant, payments] = await Promise.all([
    getPlanSettings(),
    prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { name: true, ...planFields } }),
    prisma.saaSOrder.findMany({
      where: { restaurantId, type: RESTAURANT_PLAN },
      orderBy: { id: "desc" },
      take: 50,
      select: { id: true, planName: true, amount: true, paymentMethod: true, status: true, createdAt: true, coversFrom: true, coversUntil: true },
    }),
  ]);
  return { restaurantName: restaurant.name, ...planState(restaurant, settings.restaurantGraceDays, now), creditDays: restaurant.planCreditDays, offer: offerOf(settings, now), payments };
}

export async function getAllPlans(now = new Date()) {
  const settings = await getPlanSettings();
  const [restaurants, pending, income] = await Promise.all([
    prisma.restaurant.findMany({
      where: IN_SERVICE,
      orderBy: { name: "asc" },
      select: { id: true, name: true, ...planFields, users: { where: { role: Role.RESTAURANT_OWNER }, take: 1, select: { name: true, phone: true } } },
    }),
    prisma.saaSOrder.findMany({ where: { type: RESTAURANT_PLAN, status: "PENDING" }, select: { restaurantId: true } }),
    prisma.saaSOrder.aggregate({ where: { type: RESTAURANT_PLAN, status: "APPROVED", updatedAt: { gt: new Date(now.getTime() - 30 * DAY_MS) } }, _sum: { amount: true } }),
  ]);
  const waiting = new Set(pending.map((p) => p.restaurantId));
  return {
    settings: {
      monthlyPrice: settings.restaurantMonthlyPrice,
      annualPrice: settings.restaurantAnnualPrice,
      promoPercent: settings.restaurantPromoPercent,
      promoEndsAt: settings.restaurantPromoEndsAt,
      freeMode: settings.restaurantFreeMode,
      freeUntil: settings.restaurantFreeUntil,
      freeMonths: settings.restaurantFreeMonths,
      graceDays: settings.restaurantGraceDays,
    },
    income30Days: income._sum.amount ?? 0,
    restaurants: restaurants.map(({ users, id, name, ...plan }) => ({
      id, name, owner: users[0] ?? null, creditDays: plan.planCreditDays, pendingPayment: waiting.has(id), ...planState(plan, settings.restaurantGraceDays, now),
    })),
  };
}

export async function getPlanOffer(plan: PlanKey) {
  return { name: RESTAURANT_PLANS[plan].name, ...priceOf(await getPlanSettings(), plan) };
}
