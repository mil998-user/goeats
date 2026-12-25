import { saleState } from "../../utils/saleRules";
import { prisma } from "../../config/database";
import { findContact } from "../../utils/branches";
import { SHOPPERS } from "../../utils/shoppers";
import { env } from "../../config/env";
import { countPromoDishes, isPromoComplete } from "../../utils/promotions";
import { PUBLIC_RESTAURANT } from "../../utils/publicRestaurant";
import { getPlusEnd } from "../../utils/plus";
import { hasRealEmail } from "../../utils/validation";
import { getWebBase } from "../auth/passwordReset";
import { NotificationService } from "../notifications/notification.service";
import { NotificationEvent } from "../notifications/notification.types";

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
export const NOTICE_DAYS = 3;
export const MAX_MIN_PROMOS = 20;

interface PromoVariant {
  menuItemId: number;
  price: number;
  promoPrice: number | null;
  plusPromoPrice: number | null;
  promoEndsAt: Date | null;
}

// Every restaurant keeps this many dishes on promotion. One until the administrator changes it
export async function getMinPromoDishes() {
  return (await prisma.platformSetting.findUnique({ where: { id: 1 } }))?.minPromoDishes ?? 1;
}

// When the restaurant will have fewer dishes on promotion than the minimum. null: it is already below
export function dropsBelowAt(variants: PromoVariant[], min: number, now = new Date()): Date | null {
  const ends = new Map<number, number>();
  for (const variant of variants) {
    if (!isPromoComplete(variant, now)) continue;
    const end = (variant.promoEndsAt as Date).getTime();
    ends.set(variant.menuItemId, Math.max(end, ends.get(variant.menuItemId) ?? 0));
  }
  const sorted = [...ends.values()].sort((a, b) => b - a);
  return sorted.length >= min ? new Date(sorted[min - 1]) : null;
}

// Only the dishes this place sells
const promoVariants = async (restaurantId?: number) =>
  (await prisma.menuItemVariant.findMany({
    where: { promoPrice: { not: null }, menuItem: { isActive: true, category: { restaurantId } } },
    select: { menuItemId: true, price: true, promoPrice: true, plusPromoPrice: true, promoEndsAt: true, menuItem: { select: { saleRules: true, category: { select: { restaurantId: true } } } } },
  })).filter(({ menuItem }) => saleState(menuItem.saleRules, menuItem.category.restaurantId).listed);

export async function getPromoStatus(restaurantId: number, now = new Date()) {
  const [min, variants, restaurant] = await Promise.all([
    getMinPromoDishes(),
    promoVariants(restaurantId),
    prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { needsFirstPromo: true, mapLatitude: true, mapLongitude: true } }),
  ]);
  // Without its point on the map nobody who has chosen where to receive the order finds the restaurant
  const noPoint = !!restaurant && (restaurant.mapLatitude === null || restaurant.mapLongitude === null);
  return { min, active: countPromoDishes(variants, now), dropsAt: dropsBelowAt(variants, min, now), hidden: !!restaurant?.needsFirstPromo, noPoint };
}

// A new restaurant enters the public list once it has its first promotion. After that it is never taken out
export async function openWithFirstPromo(restaurantId: number) {
  const { needsFirstPromo } = (await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { needsFirstPromo: true } })) ?? {};
  if (!needsFirstPromo) return;
  const { active, min } = await getPromoStatus(restaurantId);
  if (active >= min) await prisma.restaurant.update({ where: { id: restaurantId }, data: { needsFirstPromo: false } });
}

export async function getAllPromoStatus(now = new Date()) {
  const [min, variants, restaurants] = await Promise.all([
    getMinPromoDishes(),
    promoVariants(),
    prisma.restaurant.findMany({
      where: PUBLIC_RESTAURANT,
      select: { id: true, name: true, needsFirstPromo: true },
      orderBy: { name: "asc" },
    }),
  ]);
  const byRestaurant = new Map<number, typeof variants>();
  for (const variant of variants) {
    const id = variant.menuItem.category.restaurantId;
    byRestaurant.set(id, [...(byRestaurant.get(id) ?? []), variant]);
  }
  return {
    min,
    restaurants: restaurants.map(({ needsFirstPromo, ...restaurant }) => {
      const own = byRestaurant.get(restaurant.id) ?? [];
      const lastEnd = Math.max(0, ...own.map((variant) => variant.promoEndsAt?.getTime() ?? 0));
      return { ...restaurant, hidden: needsFirstPromo, active: countPromoDishes(own, now), dropsAt: dropsBelowAt(own, min, now), lastEnd: lastEnd ? new Date(lastEnd) : null };
    }),
  };
}

export async function setMinPromoDishes(minPromoDishes: number) {
  await prisma.platformSetting.upsert({ where: { id: 1 }, create: { id: 1, minPromoDishes }, update: { minPromoDishes } });
  // A lower minimum may already be enough for restaurants that were waiting
  const waiting = await prisma.restaurant.findMany({ where: { needsFirstPromo: true }, select: { id: true } });
  for (const { id } of waiting) await openWithFirstPromo(id);
}

const mailReady = () => !!(env.SMTP_USER || env.GMAIL_REFRESH_TOKEN);
const dayText = (date: Date) => date.toLocaleDateString("es-EC", { day: "numeric", month: "long", timeZone: "America/Guayaquil" });

// E-mails, one time each: the promotion or the Plus end in 3 days, and the day the promotion ended
export async function sendEndingNotices(now = new Date()) {
  if (!mailReady()) return;
  const web = getWebBase(process.env) ?? "";
  const soon = now.getTime() + NOTICE_DAYS * DAY_MS;

  const { min, restaurants } = await getAllPromoStatus(now);
  for (const { id, name, active, dropsAt, lastEnd } of restaurants) {
    const ending = dropsAt && dropsAt.getTime() <= soon;
    const ended = active < min && lastEnd && lastEnd <= now && now.getTime() - lastEnd.getTime() < DAY_MS;
    if (!ending && !ended) continue;
    const owner = await findContact(id);
    if (!owner || !hasRealEmail(owner.email)) continue;
    const at = (ending ? dropsAt : lastEnd) as Date;
    await NotificationService.dispatch({
      recipient: { email: owner.email, name: owner.name, userId: owner.id },
      event: NotificationEvent.RESTAURANT_PROMO_ENDING,
      eventId: `promo_${ending ? "ending" : "ended"}_${id}_${at.getTime()}`,
      data: { restaurantName: name, ended: !ending, date: dayText(at), min, appUrl: `${web}/menu` },
    });
  }

  const members = await prisma.user.findMany({ where: { isPlus: true, isActive: true, role: { in: SHOPPERS } }, select: { id: true, name: true, email: true }, take: 2000 });
  for (const member of members) {
    if (!hasRealEmail(member.email)) continue;
    const end = await getPlusEnd(member.id);
    if (!end || end <= now || end.getTime() > soon) continue;
    await NotificationService.dispatch({
      recipient: { email: member.email, name: member.name, userId: member.id },
      event: NotificationEvent.CUSTOMER_PLUS_ENDING,
      eventId: `plus_ending_${member.id}_${end.getTime()}`,
      data: { date: dayText(end), appUrl: `${web}/plus` },
    });
  }
}

export function startEndingNotices() {
  const run = () => sendEndingNotices().catch((error) => console.error("[Promotions] Could not send the notices:", error));
  const timer = setInterval(run, HOUR_MS);
  timer.unref();
  return timer;
}
