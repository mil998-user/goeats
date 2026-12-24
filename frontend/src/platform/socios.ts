import { registerPlugin } from "@capacitor/core";
import { apiRequest, getBaseApiUrl } from "../utils/api";

// Written for GoEats Socios: apps/socios/android/app/src/main/java/ec/goeats/socios/PhonePlugin.java.
// The iPhone app needs the same methods in Swift, with this same name
interface GoEatsPhone {
  startTracking(options: { url: string; key: string }): Promise<void>;
  stopTracking(): Promise<void>;
  keepAwake(options: { on: boolean }): Promise<void>;
  printPage(options: { name: string }): Promise<{ printed: boolean }>;
  saveFile(options: { name: string; type: string; data: string }): Promise<{ saved: boolean }>;
  power(): Promise<{ brand: string; unrestricted: boolean }>;
  openAppSettings(): Promise<void>;
}
export const Phone = registerPlugin<GoEatsPhone>("GoEatsPhone");

// From here on the phone talks to the server alone, with a key that only sends positions
export async function startTracking() {
  const { key } = await apiRequest("/delivery/tracking", { method: "POST" });
  await Phone.startTracking({ url: `${getBaseApiUrl()}/delivery/track`, key });
}

const AWAKE_KEY = "goeats_keep_awake";
export const isAwakeOn = () => localStorage.getItem(AWAKE_KEY) !== "off";
export const setAwakeOn = (on: boolean) => localStorage.setItem(AWAKE_KEY, on ? "on" : "off");
