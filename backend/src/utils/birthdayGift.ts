import { OrderStatus, OrderType, Prisma } from "@prisma/client";
import { prisma } from "../config/database";
import { saleState } from "./saleRules";

// Birthday gift: a portion of the menu for free, once a year, together with an order.
// The central writes the conditions (Restaurant.birthdayGift, JSON) and they are the same in its branches.
// The gifted line of the order says who it was for (OrderItem.giftFor)

export interface BirthdayGift {
  on: boolean;
  portion: number; // of the menu of the central
  daysBefore: number;
  daysAfter: number;
  minOrder: number; // in dishes, without shipping
  freeExtras: boolean; // the varieties with an extra price are free too
  types: OrderType[];
}

export const GIFT_GROUP = "Regalo";
export const GIFT_CHOICE = { group: GIFT_GROUP, name: "Cumpleaños", price: 0, fixed: true };

const DAY_MS = 24 * 60 * 60 * 1000;
const ECUADOR_OFFSET_MS = 5 * 60 * 60 * 1000;
const MAX_DAYS = 15;
// Two birthdays in a row, one asked as late as possible and the other as early, are at least this far apart.
// Counting days and not years, changing the date does not give a second gift
const ONCE_EVERY_DAYS = 365 - 2 * MAX_DAYS - 1;

export function readBirthdayGift(raw: string | null | undefined): BirthdayGift | null {
  try {
    const value = JSON.parse(raw || "null");
    return value && typeof value === "object" && Number.isInteger(value.portion) ? value : null;
  } catch {
    return null;
  }
}

// What the settings send. null: the restaurant does not give anything
export function cleanBirthdayGift(value: any): { gift: BirthdayGift | null } | { error: string } {
  if (value === null) return { gift: null };
  if (typeof value !== "object" || Array.isArray(value)) return { error: "El regalo de cumpleaños no es válido." };
  const portion = Number(value.portion);
  if (!Number.isInteger(portion) || portion <= 0) return { error: "Elige qué regalas por el cumpleaños." };
  const isDays = (days: unknown): days is number => Number.isInteger(days) && (days as number) >= 0 && (days as number) <= MAX_DAYS;
  if (!isDays(value.daysBefore) || !isDays(value.daysAfter)) return { error: `Los días antes y después del cumpleaños van de 0 a ${MAX_DAYS}.` };
  const minOrder = Number(value.minOrder ?? 0);
  if (!Number.isFinite(minOrder) || minOrder < 0 || minOrder > 500) return { error: "La compra mínima del regalo debe ser de $0 a $500." };
  const types = Object.values(OrderType).filter((type) => Array.isArray(value.types) && value.types.includes(type));
  if (types.length === 0) return { error: "Marca en qué pedidos vale el regalo de cumpleaños." };
  return {
    gift: { on: value.on === true, portion, daysBefore: value.daysBefore, daysAfter: value.daysAfter, minOrder: Math.round(minOrder * 100) / 100, freeExtras: value.freeExtras !== false, types },
  };
}

// "1990-02-29" -> the date. undefined: it is not a real date of a living person. Empty: they took it out
export function readBirthDate(value: unknown, now = new Date()): Date | null | undefined {
  if (value === null || value === "") return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || !date.toISOString().startsWith(value)) return undefined;
  const age = now.getUTCFullYear() - date.getUTCFullYear();
  return date.getTime() < now.getTime() && age <= 120 ? date : undefined;
}
export const writeBirthDate = (date: Date | null) => date?.toISOString().slice(0, 10) ?? null;

// Whoever was born on 29 February celebrates on the 28th in the other years
function birthdayIn(year: number, birthDate: Date) {
  const day = new Date(Date.UTC(year, birthDate.getUTCMonth(), birthDate.getUTCDate()));
  return day.getUTCMonth() === birthDate.getUTCMonth() ? day.getTime() : day.getTime() - DAY_MS;
}

// Last day to ask for the gift ("2026-12-30"), or null when it is not the time
export function giftUntil(birthDate: Date, { daysBefore, daysAfter }: Pick<BirthdayGift, "daysBefore" | "daysAfter">, now = new Date()): string | null {
  const today = Math.floor((now.getTime() - ECUADOR_OFFSET_MS) / DAY_MS) * DAY_MS;
  const year = new Date(today).getUTCFullYear();
  // Near New Year the birthday can be of the year before or the next one
  const birthday = [year - 1, year, year + 1].map((y) => birthdayIn(y, birthDate)).find((day) => today >= day - daysBefore * DAY_MS && today <= day + daysAfter * DAY_MS);
  return birthday === undefined ? null : new Date(birthday + daysAfter * DAY_MS).toISOString().slice(0, 10);
}

type Db = Prisma.TransactionClient | typeof prisma;
export interface GiftPlace {
  id: number;
  parentId: number | null;
}

const giftPortion = { include: { menuItem: { select: { id: true, name: true, saleRules: true, adultsOnly: true, isActive: true } } } } satisfies Prisma.MenuItemVariantDefaultArgs;

// The gift of a place and its portion in the menu of that place. null: it does not give one now
export async function findGift(db: Db, place: GiftPlace) {
  const { birthdayGift } = await db.restaurant.findUniqueOrThrow({ where: { id: place.parentId ?? place.id }, select: { birthdayGift: true } });
  const gift = readBirthdayGift(birthdayGift);
  if (!gift?.on) return null;
  const variant = await db.menuItemVariant.findFirst({
    where: { OR: [{ id: gift.portion }, { sourceId: gift.portion }], menuItem: { isActive: true, adultsOnly: false, category: { restaurantId: place.id } } },
    ...giftPortion,
  });
  if (!variant || !saleState(variant.menuItem.saleRules, place.id).open) return null;
  return { gift, variant };
}

// They already had it here, or in another place of the same brand. A cancelled order gives it back
export async function hadGift(db: Db, place: GiftPlace, userId: number, now = new Date()) {
  const brandId = place.parentId ?? place.id;
  const count = await db.orderItem.count({
    where: {
      giftFor: userId,
      createdAt: { gt: new Date(now.getTime() - ONCE_EVERY_DAYS * DAY_MS) },
      order: { status: { not: OrderStatus.CANCELLED }, restaurant: { OR: [{ id: brandId }, { parentId: brandId }] } },
    },
  });
  return count > 0;
}

const money = (value: number) => `$${value.toFixed(2)}`;

// Must be the first step of the transaction: two orders of the same person wait their turn, and the second one already sees the gift
export async function lockGift(tx: Prisma.TransactionClient, userId: number | null) {
  if (!userId) throw new Error("Inicia sesión para pedir tu regalo de cumpleaños.");
  await tx.$queryRaw`SELECT id FROM User WHERE id = ${userId} FOR UPDATE`;
}

// Checks everything again when the order is placed
export async function claimGift(tx: Prisma.TransactionClient, place: GiftPlace, userId: number, type: OrderType, dishes: number) {
  const found = await findGift(tx, place);
  if (!found) throw new Error("El regalo de cumpleaños no está disponible ahora. Quítalo para seguir.");
  const { gift, variant } = found;
  const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { birthDate: true } });
  if (!user.birthDate || !giftUntil(user.birthDate, gift)) throw new Error("Tu regalo solo se puede pedir en los días de tu cumpleaños.");
  if (!gift.types.includes(type)) throw new Error("El regalo de cumpleaños no vale para este tipo de pedido.");
  if (dishes < gift.minOrder) throw new Error(`Para llevar tu regalo, pide al menos ${money(gift.minOrder)} en platos.`);
  if (await hadGift(tx, place, userId)) throw new Error("Ya usaste tu regalo de cumpleaños de este año.");
  return { gift, variant };
}
