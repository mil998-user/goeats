import crypto from "crypto";
import { env } from "../config/env";

// Key that lets the phone that placed a table order (QR, without an account) follow only that order.
// It is signed with the server secret, so it can't be guessed for another order.
export function tableOrderToken(orderId: number) {
  return crypto.createHmac("sha256", env.JWT_SECRET).update(`table-order:${orderId}`).digest("base64url").slice(0, 32);
}

export function isTableOrderToken(orderId: number, token: unknown) {
  if (typeof token !== "string" || token.length !== 32) return false;
  const expected = Buffer.from(tableOrderToken(orderId));
  const given = Buffer.from(token);
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}
