// Rules of the public pages, without React, so they can be tested
import { calculateShippingCost } from "../../utils/shipping.ts";

export interface NamedItem {
  id: number;
  name: string;
}

export interface PublicRestaurant {
  id: number;
  name: string;
  slug: string;
  logo?: string | null;
  coverImage?: string | null;
  promoText?: string | null;
  mapLatitude?: number | null;
  mapLongitude?: number | null;
  openingHours?: string | null;
  // Places of the same brand share a card, see onePerBrand
  brandId?: number;
  brandName?: string | null;
  servedBy?: string;
  places?: number;
  km?: number | null;
  ordersThisWeek?: number;
  ratingAverage?: number | null;
  ratingCount?: number;
  categories?: NamedItem[];
  subcategories?: NamedItem[];
}

export interface CourierTerms {
  basePrice: number;
  pricePerKm: number;
  costPerOrder: number;
  plusDriverBonus: number;
  freeOrders: number;
  maxOrders: number;
}

// Under the name of a brand with several places: who serves this person
export const servedText = ({ places = 1, servedBy, km }: Pick<PublicRestaurant, "places" | "servedBy" | "km">) =>
  places < 2 ? "" : km == null ? `${places} locales` : `Te atiende: ${servedBy}, a ${km.toFixed(1)}\u00a0km`;

const round2 = (value: number) => Math.round(value * 100) / 100;
export const money = (value: number) => `$${value.toFixed(2)}`;

// Only our own images or https ones
const DISH_PICTURE = /^(https?:\/\/[\w.:-]+)?(\/[\w-]+)*\/menu\/items\/\d+\/picture\?v=\d+$/;
export const safeImage = (value?: string | null) =>
  typeof value === "string" && (/^(https:\/\/|\/[\w./-]+$|data:image\/)/.test(value) || DISH_PICTURE.test(value)) ? value : null;

export const foodNames = (r: PublicRestaurant) => [...new Set([...(r.subcategories || []), ...(r.categories || [])].map((c) => c.name))];

// Without accents or capitals: "pizzeria" finds "Pizzería"
const plain = (text: string) => text.toLocaleLowerCase("es").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

// Finds by the name of the place, by its food or by one of its dishes on promotion
export function matchesSearch(r: PublicRestaurant, text: string, dishNames: string[] = []) {
  const wanted = plain(text);
  return !wanted || [r.name, ...foodNames(r), ...dishNames].some((name) => plain(name).includes(wanted));
}

// Order of the cravings; a name that is not here goes after these
const CRAVINGS = ["hamburguesas", "pizza", "pollo", "sushi", "mexicana", "bbq", "postres", "china", "saludable"];
// Too general to be a craving: only shown when there is nothing else
const GENERIC = ["comida rápida", "bebidas"];
const cravingRank = (name: string) => {
  const key = name.toLocaleLowerCase("es");
  const at = CRAVINGS.indexOf(key);
  return at >= 0 ? at : CRAVINGS.length + Number(GENERIC.includes(key));
};

// What there is to eat, from the real restaurants: each food with a photo of a place that serves it
export function getFoods(list: PublicRestaurant[]) {
  const byName = new Map<string, PublicRestaurant[]>();
  list.forEach((r) => foodNames(r).forEach((name) => byName.set(name, [...(byName.get(name) || []), r])));
  const used = new Set<string>();
  return [...byName]
    .sort((a, b) => cravingRank(a[0]) - cravingRank(b[0]) || b[1].length - a[1].length)
    .map(([name, places]) => {
      // The place with the fewest categories shows that food best: pizza gets the pizzeria
      const covers = [...places].sort((a, b) => foodNames(a).length - foodNames(b).length).map((r) => safeImage(r.coverImage));
      const photo = covers.find((c) => c && !used.has(c)) || null;
      if (photo) used.add(photo);
      return { name, photo };
    })
    .filter((food) => food.photo)
    .slice(0, 8);
}

// What a courier keeps of one delivery, with the same formula the server charges
export function courierGain(terms: CourierTerms, km: number, plus = false) {
  const fare = calculateShippingCost(terms, km);
  const cost = plus ? 0 : terms.costPerOrder;
  const bonus = plus ? terms.plusDriverBonus : 0;
  return { fare, cost, bonus, total: round2(fare - cost + bonus) };
}

// What a customer would pay for shipping in a month, against the monthly Plus plan
export function plusSaving(terms: Pick<CourierTerms, "basePrice" | "pricePerKm">, orders: number, km: number, monthly: number) {
  const shipping = round2(calculateShippingCost(terms, km) * orders);
  return { shipping, saving: round2(shipping - monthly) };
}

// How many months a plan lasts, to compare them by month
export function planMonths(period?: string | null) {
  if (!period) return 1;
  if (/a[ñn]o|anual/i.test(period)) return 12;
  return Number(period.match(/\d+/)?.[0]) || 1;
}
