import crypto from "crypto";

export const RESET_MINUTES = 30;

interface ResetUser {
  id: number;
  email: string | null;
  password: string;
}

// The signature covers the current password hash and e-mail, so the link dies as soon as either one changes:
// it works only once and nothing has to be stored.
function sign(user: ResetUser, expiresAt: string, secret: string) {
  return crypto
    .createHmac("sha256", secret)
    .update(JSON.stringify(["password-reset", user.id, expiresAt, user.email, user.password]))
    .digest("base64url");
}

export function createResetToken(user: ResetUser, secret: string, now = Date.now()) {
  const expiresAt = String(now + RESET_MINUTES * 60 * 1000);
  return `${user.id}.${expiresAt}.${sign(user, expiresAt, secret)}`;
}

// Says which account to load; it proves nothing until isResetTokenFor checks the signature
export function getResetUserId(token: unknown) {
  const match = typeof token === "string" ? /^(\d{1,9})\.\d{13}\.[\w-]{43}$/.exec(token) : null;
  return match ? Number(match[1]) : null;
}

export function isResetTokenFor(token: unknown, user: ResetUser, secret: string, now = Date.now()) {
  if (typeof token !== "string" || getResetUserId(token) !== user.id) return false;
  const [, expiresAt, signature] = token.split(".");
  if (Number(expiresAt) <= now) return false;
  return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(sign(user, expiresAt, secret)));
}

const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3})(:\d{1,5})?$/;

// Web address for the links sent by e-mail. A request could lie about where it comes from, so its origin
// only counts outside production and for this machine or the local network.
export function getWebBase(settings: Record<string, string | undefined>, origin?: string) {
  const configured = settings.APP_URL?.trim() || settings.CORS_ORIGINS?.split(",").map((o) => o.trim()).find(Boolean);
  if (configured) return configured.replace(/\/+$/, "");
  if (settings.NODE_ENV === "production") return null;
  return origin && LOCAL_ORIGIN.test(origin) ? origin : "http://localhost:5173";
}
