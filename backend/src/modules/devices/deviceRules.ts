import crypto from "crypto";

const DAY_MS = 24 * 60 * 60 * 1000;
export const WEB_SESSION_MS = 8 * 60 * 60 * 1000; // A register is shared: the web asks for the password again each shift
export const APP_IDLE_MS = 90 * DAY_MS;
// Two requests of the same phone may renew at once, or the answer may get lost on the way
const PREVIOUS_KEY_MS = 60 * 1000;

interface AliveFields {
  app: string;
  createdAt: Date;
  lastSeenAt: Date;
  revokedAt: Date | null;
}
interface RefreshFields extends AliveFields {
  refreshHash: string | null;
  previousHash: string | null;
  rotatedAt: Date | null;
  keyUsed: boolean;
}

export const hashKey = (key: string) => crypto.createHash("sha256").update(key).digest("hex");
export const newKey = () => crypto.randomBytes(32).toString("base64url");
// Always the same answer for the same key: whoever renews twice gets one session, not two that close each other
export const nextKey = (secret: string, deviceId: number, key: string) =>
  crypto.createHmac("sha256", secret).update(`refresh:${deviceId}:${key}`).digest("base64url");

export function isDeviceAlive(device: AliveFields, now = new Date()) {
  if (device.revokedAt) return false;
  return device.app === "web"
    ? now.getTime() - device.createdAt.getTime() < WEB_SESSION_MS
    : now.getTime() - device.lastSeenAt.getTime() < APP_IDLE_MS;
}

// rotate: a new key. repeat: hand over again the one already made. close: an old key came back, someone copied it
export function readRefresh(device: RefreshFields, key: string, now = new Date()): "rotate" | "repeat" | "close" | "refuse" {
  if (!device.refreshHash || !isDeviceAlive(device, now)) return "refuse";
  const hash = hashKey(key);
  if (hash === device.refreshHash) return "rotate";
  if (hash !== device.previousHash) return "refuse";
  const recent = !!device.rotatedAt && now.getTime() - device.rotatedAt.getTime() <= PREVIOUS_KEY_MS;
  return recent || !device.keyUsed ? "repeat" : "close";
}

const BROWSERS: [RegExp, string][] = [[/Edg/, "Edge"], [/OPR|Opera/, "Opera"], [/SamsungBrowser/, "Samsung Internet"], [/Firefox|FxiOS/, "Firefox"], [/Chrome|CriOS/, "Chrome"], [/Safari/, "Safari"]];
const SYSTEMS: [RegExp, string][] = [[/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Android/, "Android"], [/Windows/, "Windows"], [/Mac OS X|Macintosh/, "Mac"], [/CrOS/, "Chromebook"], [/Linux/, "Linux"]];

export function deviceLabel(userAgent: string | undefined) {
  const find = (list: [RegExp, string][]) => list.find(([pattern]) => pattern.test(userAgent ?? ""))?.[1];
  const [browser, system] = [find(BROWSERS), find(SYSTEMS)];
  return browser && system ? `${browser} en ${system}` : browser ?? system ?? "Navegador";
}
