import { prisma } from "../config/database";
import { SHOPPERS } from "./shoppers";

// Plus lasts what the plan paid for (engineers' answer pending; provisional, 25 nov):
// monthly 1 month, six-monthly 6, yearly 12. Plus given by hand by the administrator has no end.
export function planMonths(plan: { planName: string; period?: string | null }) {
  const text = `${plan.period || ""} ${plan.planName}`.toLowerCase();
  if (/anual|año|12/.test(text)) return 12;
  if (/semestral|6 meses|seis/.test(text)) return 6;
  if (/trimestral|3 meses/.test(text)) return 3;
  return 1;
}

export function addMonths(date: Date, months: number) {
  const end = new Date(date);
  end.setMonth(end.getMonth() + months);
  return end;
}

// Purchases from oldest to newest. Renewing before the end adds the new time after what is left
export function plusEndOf(purchases: { at: Date; months: number }[]): Date | null {
  return purchases.reduce<Date | null>((end, { at, months }) => addMonths(end && end > at ? end : at, months), null);
}

// When the Plus of this customer ends, or null when it has no end (or the customer has no Plus)
export async function getPlusEnd(userId: number) {
  const purchases = await prisma.saaSOrder.findMany({
    where: { userId, type: "PLUS_SUBSCRIPTION", status: "APPROVED" },
    orderBy: { updatedAt: "asc" },
    select: { planName: true, updatedAt: true },
  });
  if (purchases.length === 0) return null;
  const plans = await prisma.saaSPlan.findMany({ where: { name: { in: purchases.map((p) => p.planName) } }, select: { name: true, period: true } });
  const periods = new Map(plans.map((plan) => [plan.name, plan.period]));
  return plusEndOf(purchases.map((p) => ({ at: p.updatedAt, months: planMonths({ planName: p.planName, period: periods.get(p.planName) }) })));
}

// Plus right now, after switching it off if its time is over
export async function hasPlus(userId: number) {
  await expirePlusIfDue(userId);
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { isPlus: true } });
  return !!user?.isPlus;
}

// Switches Plus off when its time is over. Returns true when it was switched off
export async function expirePlusIfDue(userId: number, now = new Date()) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { isPlus: true } });
  if (!user?.isPlus) return false;
  const end = await getPlusEnd(userId);
  if (!end || end.getTime() > now.getTime()) return false;
  await prisma.user.updateMany({ where: { id: userId, isPlus: true }, data: { isPlus: false } });
  return true;
}

// Every hour, all the customers whose Plus is over
export function startPlusWatcher() {
  const run = async () => {
    const users = await prisma.user.findMany({ where: { isPlus: true, role: { in: SHOPPERS } }, select: { id: true }, take: 2000 });
    for (const user of users) await expirePlusIfDue(user.id);
  };
  run().catch((error) => console.error("[Plus] Could not check expired plans:", error));
  const timer = setInterval(() => run().catch((error) => console.error("[Plus] Could not check expired plans:", error)), 60 * 60 * 1000);
  timer.unref();
  return timer;
}
