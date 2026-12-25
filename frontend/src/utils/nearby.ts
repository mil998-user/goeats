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
