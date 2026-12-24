import { useEffect, useMemo, useState } from "react";
import { useLive } from "../../hooks/useLive";
import { useNow } from "../../hooks/useNow";
import { apiRequest } from "../../utils/api";
import { getOpenStatus, parseWeeklyHours } from "../../utils/openingHours";
import type { PlanOffer } from "../../utils/restaurantPlan";
import type { PlusPlan } from "../PlusCheckout";
import type { CourierTerms, PublicRestaurant } from "./storeRules";

export interface PromoDish {
  id: number;
  name: string;
  variantName: string;
  image: string | null;
  price: number;
  regularPrice: number | null;
  plusPrice: number | null;
  promoEndsAt: string | null;
  restaurant: { id: number; name: string; slug: string; openingHours: string | null };
}

export interface SiteTerms {
  plans: PlusPlan[];
  courier: CourierTerms;
  minPromoDishes: number;
  restaurantPlan: PlanOffer;
}

const statusOf = (hours: string | null | undefined, now: number) => {
  const week = parseWeeklyHours(hours);
  return week ? getOpenStatus(week, new Date(now)) : null;
};

// Open first, then the ones without a schedule, and the closed ones last
const withStatus = (list: PublicRestaurant[], now: number) =>
  list
    .map((r) => {
      const status = statusOf(r.openingHours, now);
      return { r, status, rank: status ? (status.isOpen ? 0 : 2) : 1 };
    })
    .sort((a, b) => a.rank - b.rank || Number(!!b.r.promoText) - Number(!!a.r.promoText) || (b.r.ordersThisWeek || 0) - (a.r.ordersThisWeek || 0));

export type Listed = ReturnType<typeof withStatus>[number];

// Restaurants and promotions of the main page. They stay up to date by themselves
export function useStore() {
  const [restaurants, setRestaurants] = useState<PublicRestaurant[] | null>(null); // null while they load
  const [dishes, setDishes] = useState<PromoDish[]>([]);

  const load = async () => {
    await Promise.all([
      apiRequest("/restaurants/public/list")
        .then((res) => setRestaurants((res.restaurants || []).filter((r: PublicRestaurant) => r.slug)))
        // What was on screen stays there if the signal fails
        .catch(() => setRestaurants((shown) => shown ?? [])),
      apiRequest("/site/promos").then((res) => setDishes(res.dishes || [])).catch(() => undefined),
    ]);
  };
  useEffect(() => {
    load();
  }, []);
  useLive({ topics: ["restaurants-list"], watch: { name: "watch-list" }, waitMs: 1500 }, load);

  const now = useNow(); // Opens and closes by itself at its hour
  const listed = useMemo(() => withStatus(restaurants || [], now), [restaurants, now]);
  // A dish of a closed restaurant, or one whose promotion just ended, cannot be ordered now
  const openDishes = useMemo(
    () => dishes.filter((d) => statusOf(d.restaurant.openingHours, now)?.isOpen !== false && (!d.promoEndsAt || new Date(d.promoEndsAt).getTime() > now)),
    [dishes, now]
  );
  return { loading: restaurants === null, listed, dishes: openDishes, openNow: listed.filter((x) => x.status?.isOpen).length };
}

// Prices and rates of today. null while they load, or if they could not be read: the page never shows an invented number
export function useTerms() {
  const [terms, setTerms] = useState<SiteTerms | null>(null);
  const load = () => apiRequest("/site/terms").then(setTerms).catch(() => undefined);
  useEffect(() => {
    load();
  }, []);
  useLive({ topics: ["plans", "rates", "promotions"] }, load);
  return terms;
}
