export type PushResult = "sent" | "dead-token" | "retry" | "failed";

const RETRY_SECONDS = [5, 15, 45, 120];

// attempts: how many times it was already tried. null: no more
export function nextAttempt(attempts: number, now = new Date()): Date | null {
  const wait = RETRY_SECONDS[attempts - 1];
  return wait ? new Date(now.getTime() + wait * 1000) : null;
}

// Someone who works and also orders has both apps: each notice goes to the one that can open it. The web opens all
export const fitsApp = (url: string, app: string) => (app === "socios" ? !url.startsWith("/customer") : app !== "goeats" || url === "/aparatos" || url.startsWith("/customer"));

interface Message {
  id: number;
  kind: string;
  title: string;
  body: string;
  url: string;
  dedupeKey: string;
  expiresAt: Date;
}

// Android channels, created by the app (frontend/src/push/pushNative.ts). The person can silence each one on its own
const URGENT = ["new-order-accepted", "table-order", "cook", "serve", "offer", "no-driver"];
const OWN_CHANNEL: Record<string, string> = { "new-order": "nuevos", answered: "silencio", rate: "recordatorios" };
const channelOf = (kind: string) => OWN_CHANNEL[kind] ?? (URGENT.includes(kind) ? "pedidos" : "avisos");

// Message of the HTTP v1 API of Firebase
export function toFcm(message: Message, device: { platform: string; pushToken: string }, now = new Date()) {
  const seconds = Math.max(1, Math.round((message.expiresAt.getTime() - now.getTime()) / 1000));
  // Without the device: a second notice about the same thing replaces the first one on the screen
  const tag = message.dedupeKey.split(":").slice(0, 3).join(":").slice(0, 60);
  const data = { id: String(message.id), kind: message.kind, url: message.url, tag };
  const { title, body } = message;
  if (device.platform === "android") {
    return { token: device.pushToken, notification: { title, body }, data, android: { priority: "HIGH", ttl: `${seconds}s`, notification: { channel_id: channelOf(message.kind), tag, sound: message.kind === "answered" ? undefined : "default" } } };
  }
  if (device.platform === "ios") {
    const headers = { "apns-priority": "10", "apns-expiration": String(Math.round(message.expiresAt.getTime() / 1000)), "apns-collapse-id": tag };
    return { token: device.pushToken, notification: { title, body }, data, apns: { headers, payload: { aps: { sound: "default" } } } };
  }
  // The service worker draws it (public/sw.js); with `notification` the browser would show it a second time
  return { token: device.pushToken, data: { ...data, title, body }, webpush: { headers: { TTL: String(seconds), Urgency: "high" } } };
}

export function readFcmAnswer(status: number, json: any): PushResult {
  if (status >= 200 && status < 300) return "sent";
  const codes: unknown[] = Array.isArray(json?.error?.details) ? json.error.details.map((detail: any) => detail?.errorCode) : [];
  // The app was removed, or the address belongs to another Firebase project
  if (codes.includes("UNREGISTERED") || codes.includes("SENDER_ID_MISMATCH")) return "dead-token";
  // 401: the access key ended and the next try asks for another
  return status === 401 || status === 429 || status >= 500 ? "retry" : "failed";
}
