import { NextFunction, Request, Response } from "express";
import { prisma } from "../../config/database";
import { publicListVersion } from "../../config/publicList";
import { getLeftToday } from "../../utils/dailyLimit";
import { PUBLIC_RESTAURANT } from "../../utils/publicRestaurant";
import { isPromoActive, toSaleVariant } from "../../utils/promotions";
import { dishPictures } from "../../utils/dishPictures";
import { saleState } from "../../utils/saleRules";
import { DRIVER_FREE_LIMIT, DRIVER_MAX_ORDERS, getActiveDeliveryRate } from "../delivery/delivery.controller";
import { getMinPromoDishes } from "../promotions/promotions.service";
import { getPlanSettings, offerOf } from "../restaurant-plan/restaurantPlan.service";

// What the public pages show to people without an account. Nothing here belongs to anybody
const MAX_DISHES = 12;
const MAX_PER_RESTAURANT = 3;
const CACHE_MS = 30_000;

const MAX_KEPT = 50;

// One answer per group of restaurants asked for; "" is the whole country
const kept = new Map<string, { expiresAt: number; version: number; dishes: unknown[] }>();

async function findPromoDishes(now: Date, only?: number[]) {
  const variants = await prisma.menuItemVariant.findMany({
    where: {
      promoPrice: { not: null },
      promoEndsAt: { gt: now },
      menuItem: {
        isActive: true,
        category: { restaurant: { ...PUBLIC_RESTAURANT, needsFirstPromo: false, ...(only && { id: { in: only } }) } },
      },
    },
    select: {
      id: true, name: true, price: true, promoPrice: true, plusPromoPrice: true, promoEndsAt: true, stockLimit: true,
      menuItem: { select: { id: true, sourceId: true, saleRules: true, category: { select: { restaurant: { select: { id: true, parentId: true, ownListing: true } } } } } },
    },
    orderBy: { id: "asc" },
  });
  const active = variants.filter((variant) => isPromoActive(variant, now) && saleState(variant.menuItem.saleRules, variant.menuItem.category.restaurant.id, now).open);
  const left = await getLeftToday(prisma, active);

  // One card per dish, with its best discount; the biggest discounts go first
  const saving = (v: (typeof active)[number]) => 1 - (v.promoPrice as number) / v.price;
  // The places shown together as one brand count as one, and so does a dish they all have
  const brandOf = ({ menuItem: { category: { restaurant } } }: (typeof active)[number]) => (restaurant.parentId && !restaurant.ownListing ? restaurant.parentId : restaurant.id);
  const dishOf = (variant: (typeof active)[number]) => (brandOf(variant) === variant.menuItem.category.restaurant.id ? variant.menuItem.id : variant.menuItem.sourceId ?? variant.menuItem.id);
  const best = new Map<number, (typeof active)[number]>();
  for (const variant of active) {
    if (left.get(variant.id) === 0) continue;
    const other = best.get(dishOf(variant));
    if (!other || saving(variant) > saving(other)) best.set(dishOf(variant), variant);
  }

  // The pictures are heavy: they are only read for the dishes that may be shown
  const ranked = [...best.values()].sort((a, b) => saving(b) - saving(a)).slice(0, MAX_DISHES * 5);
  const owners = await prisma.menuItem.findMany({
    where: { id: { in: ranked.map((v) => v.menuItem.id) } },
    select: { id: true, name: true, category: { select: { restaurant: { select: { id: true, name: true, slug: true, openingHours: true, ownListing: true, parent: { select: { name: true } } } } } } },
  });
  const byId = new Map(owners.map((dish) => [dish.id, dish]));
  const perRestaurant = new Map<number, number>();
  const chosen = ranked.filter((variant) => {
    if (!byId.has(variant.menuItem.id)) return false;
    const restaurantId = brandOf(variant);
    const count = perRestaurant.get(restaurantId) ?? 0;
    perRestaurant.set(restaurantId, count + 1);
    return count < MAX_PER_RESTAURANT;
  }).slice(0, MAX_DISHES);
  const pictures = await dishPictures(chosen.map((v) => v.menuItem.sourceId ?? v.menuItem.id));
  const imageById = new Map(chosen.map((v) => [v.menuItem.id, pictures.get(v.menuItem.sourceId ?? v.menuItem.id) ?? null]));
  // A dish without a photo shows the one of its place, or of the central
  const placeOf = (variant: (typeof chosen)[number]) => variant.menuItem.category.restaurant.id;
  const bare = [...new Set(chosen.filter((v) => !imageById.get(v.menuItem.id)).map(placeOf))];
  const covers = bare.length ? await prisma.restaurant.findMany({ where: { id: { in: bare } }, select: { id: true, coverImage: true, parent: { select: { coverImage: true } } } }) : [];
  const coverById = new Map(covers.map((place) => [place.id, place.coverImage || place.parent?.coverImage || null]));

  return chosen.map((variant) => {
    const dish = byId.get(variant.menuItem.id)!;
    const { parent, ownListing, ...place } = dish.category.restaurant;
    const { price, regularPrice, plusPrice, promoEndsAt } = toSaleVariant(variant, { now });
    return { id: dish.id, name: dish.name, variantName: variant.name, image: imageById.get(dish.id) ?? coverById.get(placeOf(variant)) ?? null, price, regularPrice, plusPrice, promoEndsAt, restaurant: { ...place, name: (!ownListing && parent?.name) || place.name } };
  });
}

export async function getPromoDishes(req: Request, res: Response, next: NextFunction) {
  try {
    const now = new Date();
    // ?locales=1,2: only the restaurants that reach the visitor
    const wanted = req.query.locales;
    if (wanted !== undefined && (typeof wanted !== "string" || !/^\d{1,9}(,\d{1,9}){0,199}$/.test(wanted))) {
      return res.status(400).json({ success: false, message: "La lista de locales no es válida." });
    }
    const only = wanted?.split(",").map(Number).sort((a, b) => a - b);
    const key = only?.join() ?? "";
    // A change in any menu moves the version, so nobody sees an old price for long
    const known = kept.get(key);
    if (known && known.version === publicListVersion() && known.expiresAt > now.getTime()) {
      return res.json({ success: true, dishes: known.dishes });
    }
    const version = publicListVersion();
    const dishes = await findPromoDishes(now, only);
    if (version === publicListVersion()) {
      if (kept.size >= MAX_KEPT) kept.clear();
      kept.set(key, { expiresAt: now.getTime() + CACHE_MS, version, dishes });
    }
    return res.json({ success: true, dishes });
  } catch (error) {
    next(error);
  }
}

// Prices and rules that the information pages explain, as the administrator has them today
export async function getTerms(_req: Request, res: Response, next: NextFunction) {
  try {
    const [plans, rate, minPromoDishes, settings] = await Promise.all([
      prisma.saaSPlan.findMany({
        where: { type: "PLUS_SUBSCRIPTION" },
        orderBy: { id: "asc" },
        select: { id: true, name: true, type: true, amount: true, period: true, discount: true, description: true },
      }),
      getActiveDeliveryRate(),
      getMinPromoDishes(),
      getPlanSettings(),
    ]);
    const { basePrice, pricePerKm, costPerOrder, plusDriverBonus } = rate;
    return res.json({
      success: true,
      plans,
      courier: { basePrice, pricePerKm, costPerOrder, plusDriverBonus, freeOrders: DRIVER_FREE_LIMIT, maxOrders: DRIVER_MAX_ORDERS },
      minPromoDishes,
      restaurantPlan: offerOf(settings),
    });
  } catch (error) {
    next(error);
  }
}
