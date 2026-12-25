import { useEffect, useMemo, useState } from "react";
import { useLive } from "../../hooks/useLive";
import { useNow } from "../../hooks/useNow";
import { usePlace } from "../../hooks/usePlace";
import { apiRequest, pictureUrl } from "../../utils/api";
import { onePerBrand } from "../../utils/nearby";
import { getOpenStatus, parseWeeklyHours } from "../../utils/openingHours";
import type { PlanOffer } from "../../utils/restaurantPlan";
import type { PlusPlan } from "../PlusCheckout";
import type { CourierTerms, PublicRestaurant } from "./storeRules";

export interface PromoDish {
  id: number;
  name: string;
  variantName: string;
  image: string | null; // The one of its restaurant when the dish has none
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

const MAX_ASKED = 200; // Restaurants in one question, the limit of the server

// Restaurants and promotions of the main page, only the ones that reach the person. They stay up to date by themselves
export function useStore() {
  const place = usePlace();
  const [everywhere, setEverywhere] = useState<{ list: PublicRestaurant[]; maxKm: number } | null>(null); // null while they load
  const [dishes, setDishes] = useState<PromoDish[] | null>(null); // null while they load
  const [round, setRound] = useState(0);

  const load = async () => {
    await apiRequest("/restaurants/public/list")
      .then((res) => setEverywhere({ list: (res.restaurants || []).filter((r: PublicRestaurant) => r.slug), maxKm: res.maxDeliveryKm }))
      // What was on screen stays there if the signal fails
      .catch(() => setEverywhere((shown) => shown ?? { list: [], maxKm: 0 }));
  };
  useEffect(() => {
    load();
  }, []);

  const now = useNow(); // Opens and closes by itself at its hour
  const restaurants = useMemo(() => (everywhere ? onePerBrand(everywhere.list, place, everywhere.maxKm, now) : null), [everywhere, place, now]);
  // The dishes of the same restaurants. null: it is not known yet which ones reach
  const asked = !place ? "" : restaurants && restaurants.slice(0, MAX_ASKED).map((r) => r.id).join(",");
  const noneNear = !!place && asked === "";
  useEffect(() => {
    if (asked === null) return;
    let old = false;
    (noneNear ? Promise.resolve({ dishes: [] }) : apiRequest(`/site/promos${asked ? `?locales=${asked}` : ""}`))
      .then((res) => { if (!old) setDishes((res.dishes || []).map((dish: PromoDish) => ({ ...dish, image: dish.image && pictureUrl(dish.image) }))); })
      .catch(() => { if (!old) setDishes((shown) => shown ?? []); });
    return () => {
      old = true;
    };
  }, [asked, noneNear, round]);
  useLive({ topics: ["restaurants-list"], watch: { name: "watch-list" }, waitMs: 1500 }, async () => {
    await load();
    setRound((n) => n + 1); // Same restaurants, maybe other dishes
  });

  const listed = useMemo(() => withStatus(restaurants || [], now), [restaurants, now]);
  // A dish of a closed restaurant, or one whose promotion just ended, cannot be ordered now
  const reach = useMemo(() => (place ? new Set(restaurants?.map((r) => r.id)) : null), [place, restaurants]);
  const openDishes = useMemo(
    () => (dishes ?? []).filter((d) => (!reach || reach.has(d.restaurant.id)) && statusOf(d.restaurant.openingHours, now)?.isOpen !== false && (!d.promoEndsAt || new Date(d.promoEndsAt).getTime() > now)),
    [dishes, reach, now]
  );
  return { loading: restaurants === null, dishesLoading: dishes === null, noneNear: noneNear && !!everywhere?.list.length, listed, dishes: openDishes, openNow: listed.filter((x) => x.status?.isOpen).length };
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
