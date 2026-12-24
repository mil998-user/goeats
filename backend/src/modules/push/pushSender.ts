import { Device, PushMessage } from "@prisma/client";
import { readFileSync } from "fs";
import jwt from "jsonwebtoken";
import { PushResult, readFcmAnswer, toFcm } from "./pushRules";

const TIMEOUT_MS = 10000;
const FCM_URL = "https://fcm.googleapis.com";
const SCOPE = "https://www.googleapis.com/auth/firebase.messaging";

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
  token_uri: string;
}

function readAccount(): ServiceAccount | null {
  const value = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (!value) return null;
  try {
    // The content of the file that Firebase gives, or where that file is
    const account = JSON.parse(value.startsWith("{") ? value : readFileSync(value, "utf8"));
    if (account.project_id && account.client_email && account.private_key && account.token_uri) return account;
    console.error("[Push] FIREBASE_SERVICE_ACCOUNT is not the key file of a Firebase service account.");
  } catch (error) {
    // Never the value itself: it carries the private key
    console.error("[Push] FIREBASE_SERVICE_ACCOUNT could not be read:", (error as { code?: string }).code ?? "it is not valid JSON");
  }
  return null;
}
const account = readAccount();
export const pushReady = () => account !== null;

export function getWebPushConfig() {
  try {
    const config = JSON.parse(process.env.FIREBASE_WEB_CONFIG || "null");
    const vapidKey = process.env.FIREBASE_VAPID_KEY;
    return account && config && vapidKey ? { config, vapidKey } : null;
  } catch {
    return null;
  }
}

let access: { token: string; until: number } | null = null;
let asking: Promise<string> | null = null;

async function askAccess(from: ServiceAccount) {
  const assertion = jwt.sign({ scope: SCOPE }, from.private_key, { algorithm: "RS256", issuer: from.client_email, audience: from.token_uri, expiresIn: "1h" });
  const res = await fetch(from.token_uri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const json = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
  if (!res.ok || !json.access_token) throw new Error(`Google did not accept the service account (${res.status})`);
  access = { token: json.access_token, until: Date.now() + ((json.expires_in ?? 3600) - 300) * 1000 };
  return json.access_token;
}
// Many notices at once ask for a single key
async function getAccess(from: ServiceAccount) {
  if (access && access.until > Date.now()) return access.token;
  asking ??= askAccess(from).finally(() => (asking = null));
  return asking;
}

export async function sendPush(message: PushMessage, device: Device): Promise<{ result: PushResult; error?: string }> {
  if (!account || !device.pushToken) return { result: "failed", error: "Sin configurar" };
  try {
    const token = await getAccess(account);
    const base = (process.env.FCM_API_URL || FCM_URL).replace(/\/+$/, "");
    const res = await fetch(`${base}/v1/projects/${account.project_id}/messages:send`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ message: toFcm(message, { platform: device.platform, pushToken: device.pushToken }) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: { status?: string } };
    if (res.status === 401) access = null;
    const result = readFcmAnswer(res.status, json);
    return result === "sent" ? { result } : { result, error: `${res.status} ${json.error?.status ?? ""}`.trim() };
  } catch (error) {
    return { result: "retry", error: error instanceof Error ? error.message : String(error) };
  }
}
