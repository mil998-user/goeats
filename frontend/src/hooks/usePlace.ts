import { useMemo, useSyncExternalStore } from "react";
import { useAuth } from "../context/AuthContext";
import { readPlace, type Place } from "../utils/nearby";
import { canShop } from "../utils/shopper";

const KEY = "goeats_place";
const CHANGED = "goeats-place";
let unsaved: string | null = null; // For browsers that do not let pages keep anything

const readRaw = () => {
  try {
    return localStorage.getItem(KEY) ?? unsaved;
  } catch {
    return unsaved;
  }
};
const subscribe = (notify: () => void) => {
  window.addEventListener(CHANGED, notify);
  window.addEventListener("storage", notify);
  return () => {
    window.removeEventListener(CHANGED, notify);
    window.removeEventListener("storage", notify);
  };
};

export const getDevicePlace = () => readPlace(readRaw());
export function saveDevicePlace(place: Place) {
  unsaved = JSON.stringify(place);
  try {
    localStorage.setItem(KEY, unsaved);
  } catch {
    // It lasts until the page is closed
  }
  window.dispatchEvent(new Event(CHANGED));
}

// The main address of the account; without one, the place chosen in this device
export function usePlace(): Place | null {
  const { user } = useAuth();
  const raw = useSyncExternalStore(subscribe, readRaw);
  const own = canShop(user?.role) ? user : null;
  const lat = own?.deliveryLatitude;
  const lng = own?.deliveryLongitude;
  const address = own?.deliveryAddress;
  return useMemo(() => (lat != null && lng != null ? { lat, lng, address: address || "" } : readPlace(raw)), [lat, lng, address, raw]);
}
