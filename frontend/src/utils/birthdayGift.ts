import { readGroups, sumChoices, type DishChoice } from "./dishOptions.ts";

export type OrderKind = "DELIVERY" | "TAKEOUT" | "DINE_IN";

// What the restaurant gives, as written in its settings
export interface GiftRules {
  on: boolean;
  portion: number;
  daysBefore: number;
  daysAfter: number;
  minOrder: number;
  freeExtras: boolean;
  types: OrderKind[];
}

// The gift for whoever is looking. Without `until`, they have not said their birth date
export interface GiftOffer extends Omit<GiftRules, "on" | "portion"> {
  variantId: number;
  until: string | null;
  birthDate: string | null;
}

export const ORDER_KINDS: [OrderKind, string][] = [["DELIVERY", "A domicilio"], ["TAKEOUT", "Retirar en el local"], ["DINE_IN", "En la mesa"]];

// Drafts always have all the fields. Nobody gives a gift until the owner switches it on
export function readGiftRules(raw: unknown): GiftRules {
  const base: GiftRules = { on: false, portion: 0, daysBefore: 3, daysAfter: 3, minOrder: 0, freeExtras: true, types: ORDER_KINDS.map(([kind]) => kind) };
  try {
    return { ...base, ...JSON.parse(String(raw || "{}")) };
  } catch {
    return base;
  }
}

// The dialog shows the prices as they will be charged
export function giftOptions(options: string | null, variantId: number, freeExtras: boolean) {
  if (!options || !freeExtras) return options;
  const groups = readGroups(options, variantId).map((group) => ({ ...group, choices: group.choices.map((choice) => ({ ...choice, price: 0 })) }));
  return JSON.stringify({ ...JSON.parse(options), groups });
}

export const giftPrice = (offer: GiftOffer, choices: DishChoice[]) => (offer.freeExtras ? 0 : sumChoices(choices));

// Why the gift cannot go in this order, or null. `dishes` is what the paid dishes add up to
export function getGiftProblem(offer: GiftOffer, dishes: number, kind: OrderKind) {
  if (!offer.types.includes(kind)) {
    const names = ORDER_KINDS.filter(([id]) => offer.types.includes(id)).map(([, name]) => name.toLowerCase());
    return `Tu regalo vale en pedidos: ${names.join(" o ")}.`;
  }
  const missing = Math.round((offer.minOrder - dishes) * 100) / 100;
  return missing > 0 ? `Agrega $${missing.toFixed(2)} en platos para llevar tu regalo.` : null;
}

// "2026-12-28" -> "28 de diciembre"
export const dayText = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString("es-EC", { day: "numeric", month: "long" });
