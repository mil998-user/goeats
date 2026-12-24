import { parseAmount } from "./validation";

const roundMoney = (value: number) => Math.round(value * 100) / 100;

// Longest a dish can stay on promotion before the owner renews it
export const PROMO_MAX_DAYS = 90;

interface PricedVariant {
  price: number;
  promoPrice?: number | null;
  plusPromoPrice?: number | null;
  promoEndsAt?: Date | null;
}

// Who buys: GoEats Plus members get a better price in every promotion
interface Buyer {
  isPlus?: boolean;
  now?: Date;
}

export function isPromoActive(variant: PricedVariant, now = new Date()): boolean {
  return (
    variant.promoPrice !== null &&
    variant.promoPrice !== undefined &&
    variant.promoPrice > 0 &&
    variant.promoPrice < variant.price &&
    !!variant.promoEndsAt &&
    variant.promoEndsAt.getTime() > now.getTime()
  );
}

// A promotion for everyone that also gives Plus members a lower price
export function isPromoComplete(variant: PricedVariant, now = new Date()): boolean {
  const plus = variant.plusPromoPrice;
  return isPromoActive(variant, now) && plus !== null && plus !== undefined && plus > 0 && plus < (variant.promoPrice as number);
}

// The price the server charges: the promotion while it lasts (the Plus one to its members), the normal price otherwise
export function getEffectivePrice(variant: PricedVariant, { isPlus = false, now = new Date() }: Buyer = {}): number {
  if (isPlus && isPromoComplete(variant, now)) return variant.plusPromoPrice as number;
  return isPromoActive(variant, now) ? (variant.promoPrice as number) : variant.price;
}

// What a buyer sees: the price to pay and, during a promotion, the normal price and its end.
// `plusPrice` is what a buyer without Plus would pay with it; `forPlus` says the price is already the Plus one
export function toSaleVariant<T extends PricedVariant>(variant: T, { isPlus = false, now = new Date() }: Buyer = {}) {
  const { promoPrice, plusPromoPrice, promoEndsAt, ...rest } = variant;
  if (!isPromoActive(variant, now)) {
    return { ...rest, regularPrice: null, promoEndsAt: null, plusPrice: null, forPlus: false };
  }
  const complete = isPromoComplete(variant, now);
  return {
    ...rest,
    price: getEffectivePrice(variant, { isPlus, now }),
    regularPrice: variant.price,
    promoEndsAt,
    plusPrice: complete && !isPlus ? (plusPromoPrice as number) : null,
    forPlus: complete && isPlus,
  };
}

// Dishes on promotion: a dish with two portions on promotion counts once
export function countPromoDishes(variants: (PricedVariant & { menuItemId: number })[], now = new Date()): number {
  return new Set(variants.filter((variant) => isPromoComplete(variant, now)).map((variant) => variant.menuItemId)).size;
}

type PromoInput = { promoPrice: number | null; plusPromoPrice: number | null; promoEndsAt: Date | null };

// Reads the promotion fields of the menu editor. Both empty removes the promotion.
export function readPromo(body: Record<string, unknown>, price: number, now = new Date()): { error: string } | PromoInput | undefined {
  const rawPrice = body.promoPrice;
  const rawEnd = body.promoEndsAt;
  if (rawPrice === undefined && rawEnd === undefined) return undefined;

  const emptyPrice = rawPrice === null || rawPrice === "";
  const emptyEnd = rawEnd === null || rawEnd === "";
  if (emptyPrice && emptyEnd) return { promoPrice: null, plusPromoPrice: null, promoEndsAt: null };
  if (emptyPrice || emptyEnd || rawPrice === undefined || rawEnd === undefined) {
    return { error: "La promoción necesita precio y fecha de fin." };
  }

  const promoPrice = parseAmount(rawPrice);
  if (promoPrice === null) {
    return { error: "El precio de promoción no es válido." };
  }
  if (promoPrice >= price) {
    return { error: "El precio de promoción debe ser menor que el precio normal." };
  }

  // Plus members always get a better promotion than everyone else (owner's rule, 23 Dec)
  const plusPromoPrice = parseAmount(body.plusPromoPrice);
  if (plusPromoPrice === null) {
    return { error: "Escribe también el precio para clientes Plus." };
  }
  if (roundMoney(plusPromoPrice) >= roundMoney(promoPrice)) {
    return { error: "El precio para clientes Plus debe ser menor que el de promoción." };
  }

  if (typeof rawEnd !== "string" || rawEnd.length > 40) {
    return { error: "La fecha de fin de la promoción no es válida." };
  }
  const promoEndsAt = new Date(rawEnd);
  if (Number.isNaN(promoEndsAt.getTime()) || promoEndsAt.getTime() <= now.getTime()) {
    return { error: "La fecha de fin de la promoción debe ser futura." };
  }
  if (promoEndsAt.getTime() > now.getTime() + PROMO_MAX_DAYS * 24 * 60 * 60 * 1000) {
    return { error: `La promoción puede durar como máximo ${PROMO_MAX_DAYS} días.` };
  }

  return { promoPrice: roundMoney(promoPrice), plusPromoPrice: roundMoney(plusPromoPrice), promoEndsAt };
}
