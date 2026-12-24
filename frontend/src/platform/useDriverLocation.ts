import { useCallback, useEffect, useState } from "react";
import { APP, IS_APP } from "./app";

type Permission = "loading" | "granted" | "prompt" | "denied";
const plugin = () => import("@capacitor/geolocation");
const read = (state: { location: string; coarseLocation: string }): Permission => {
  if (state.location === "granted" || state.coarseLocation === "granted") return "granted";
  return state.location === "denied" ? "denied" : "prompt";
};

// orders: how many are on the way, null while it is not known. In the web the browser asks for the permission by itself
export function useDriverLocation(orders: number | null) {
  const [permission, setPermission] = useState<Permission>(IS_APP ? "loading" : "granted");
  const [sharing, setSharing] = useState(false);
  const [views, setViews] = useState(0); // Each time the app comes back to the front

  useEffect(() => {
    if (!IS_APP) return;
    const check = () => {
      if (document.hidden) return;
      setViews((n) => n + 1);
      // It fails when the location of the whole phone is off
      plugin().then(({ Geolocation }) => Geolocation.checkPermissions()).then((state) => setPermission(read(state)), () => setPermission("denied"));
    };
    check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, []);

  const ask = useCallback(async () => {
    try {
      const { Geolocation } = await plugin();
      setPermission(read(await Geolocation.requestPermissions()));
    } catch {
      setPermission("denied");
    }
  }, []);

  // Not stopped when leaving this screen: only when no order is left. The server stops it too, if this page is gone
  useEffect(() => {
    if (!IS_APP || APP !== "socios" || orders === null) return;
    let current = true;
    const run = async () => {
      const { Phone, startTracking } = await import("./socios");
      if (orders === 0) await Phone.stopTracking();
      else if (permission === "granted") await startTracking();
      else return false;
      return orders > 0;
    };
    run().then((on) => current && setSharing(on), () => current && setSharing(false));
    return () => {
      current = false;
    };
  }, [orders, permission, views]);

  return { permission, sharing, ask };
}
