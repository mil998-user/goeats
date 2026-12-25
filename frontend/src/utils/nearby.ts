import { getOpenStatus, parseWeeklyHours } from "./openingHours.ts";
import { getShippingDistanceKm } from "./shipping.ts";

// Where a person wants to receive the order
export interface Place {
  lat: number;
  lng: number;
  address: string;
}

interface OnMap {
  mapLatitude?: number | null;
  mapLongitude?: number | null;
}

// The restaurants that deliver at that place. Without a place, all of them.
// One without its point on the map is left out: nobody knows if it reaches
export const nearbyOnly = <T extends OnMap>(list: T[], place: Place | null, maxKm: number): T[] =>
  place
    ? list.filter((r) => r.mapLatitude != null && r.mapLongitude != null && getShippingDistanceKm(r.mapLatitude, r.mapLongitude, place.lat, place.lng) <= maxKm)
    : list;

export const kmTo = (r: OnMap, place: Place | null) =>
  place && r.mapLatitude != null && r.mapLongitude != null ? getShippingDistanceKm(r.mapLatitude, r.mapLongitude, place.lat, place.lng) : null;

interface Local extends OnMap {
  slug: string;
  openingHours?: string | null;
}

// Without a schedule nobody knows, and the server takes the order
export const isOpenAt = (hours: string | null | undefined, now: number) => {
  const week = parseWeeklyHours(hours);
  return !week || getOpenStatus(week, new Date(now)).isOpen;
};

// The place of a brand that serves this person: the nearest open one that reaches, or the nearest if all are closed.
// `keep`: the one they chose, respected while it reaches. null: none reaches
export function pickPlace<T extends Local>(places: T[], point: Place | null, maxKm: number, now: number, keep?: string): T | null {
  const reach = nearbyOnly(places, point, maxKm);
  const kept = reach.find((p) => p.slug === keep);
  if (kept) return kept;
  const ranked = reach.map((p) => ({ p, closed: Number(!isOpenAt(p.openingHours, now)), km: kmTo(p, point) ?? 0 }));
  return ranked.sort((a, b) => a.closed - b.closed || a.km - b.km)[0]?.p ?? null;
}

interface Listed extends Local {
  id: number;
  name: string;
  brandId?: number;
  brandName?: string | null;
}

// One card per brand, with the data of the place that would serve. `servedBy` is the name of that place
export function onePerBrand<T extends Listed>(list: T[], point: Place | null, maxKm: number, now: number) {
  const brands = new Map<number, T[]>();
  for (const place of list) {
    const id = place.brandId ?? place.id;
    brands.set(id, [...(brands.get(id) ?? []), place]);
  }
  return [...brands].flatMap(([brandId, places]) => {
    // Without a location the central goes first
    const best = pickPlace([...places].sort((a, b) => a.id - b.id), point, maxKm, now);
    return best ? [{ ...best, brandId, name: best.brandName || best.name, servedBy: best.name, places: places.length, km: kmTo(best, point) }] : [];
  });
}

// The place kept in this device by someone without an account
export function readPlace(raw: string | null): Place | null {
  try {
    const { lat, lng, address } = JSON.parse(raw || "null") ?? {};
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return { lat, lng, address: typeof address === "string" ? address : "" };
  } catch {
    return null;
  }
}
