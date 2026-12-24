import { apiRequest } from "../utils/api";
import { IS_APP } from "../platform/app";
import { pushNative } from "./pushNative";
import { pushWeb } from "./pushWeb";

export interface WebPushConfig {
  config: Record<string, string>;
  vapidKey: string;
}
// One for the web and one for the apps
export interface PushAdapter {
  status(): "granted" | "denied" | "prompt" | "unsupported";
  prepare?(): Promise<void>; // The phone takes a moment to say its permission
  ask(): Promise<boolean>;
  getAddress(config: WebPushConfig): Promise<string>;
  onOpen(handler: (url: string, id?: string) => void): () => void;
}
export const adapter: PushAdapter = IS_APP ? pushNative : pushWeb;

// loading: not known yet. off-server: GoEats has no notices set up. on: this device gets them
export type PushState = "loading" | "off-server" | "unsupported" | "denied" | "off" | "on";

const ON_KEY = "goeats_push_user"; // Whose notices this browser gets, to renew them on the next visit
let state: PushState = "loading";
let config: WebPushConfig | null = null;
const listeners = new Set<() => void>();
const set = (next: PushState) => {
  state = next;
  listeners.forEach((listener) => listener());
};
export const getPushState = () => state;
export const watchPush = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

async function register(userId: number) {
  const pushToken = await adapter.getAddress(config as WebPushConfig);
  await apiRequest("/devices/push", { method: "PUT", body: JSON.stringify({ pushToken }) });
  localStorage.setItem(ON_KEY, String(userId));
  set("on");
}

// On every sign-in. Firebase changes the address from time to time, so it is sent again
export async function startPush(userId: number) {
  set("loading");
  const answer = await apiRequest("/devices/push").catch(() => null);
  // The app already carries its Firebase data inside
  config = IS_APP ? (answer?.ready ? { config: {}, vapidKey: "" } : null) : answer?.web ?? null;
  await adapter.prepare?.().catch(() => {});
  const permission = adapter.status();
  if (!config) return set("off-server");
  if (permission === "unsupported" || permission === "denied") return set(permission);
  if (permission === "granted" && localStorage.getItem(ON_KEY) === String(userId)) {
    try {
      return await register(userId);
    } catch {
      // It can be turned on again with the button
    }
  }
  set("off");
}

export async function turnOnPush(userId: number) {
  if (!(await adapter.ask())) return set(adapter.status() === "denied" ? "denied" : "off");
  await register(userId);
}

export async function turnOffPush() {
  await apiRequest("/devices/push", { method: "PUT", body: JSON.stringify({ pushToken: null }) });
  localStorage.removeItem(ON_KEY);
  set("off");
}

export const testPush = () => apiRequest("/devices/push/test", { method: "POST" });
export const markOpened = (id: string) => apiRequest(`/push/${encodeURIComponent(id)}/opened`, { method: "POST" }).catch(() => {});
