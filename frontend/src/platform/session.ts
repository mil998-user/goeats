import { getBaseApiUrl } from "../utils/api";
import { APP, IS_APP } from "./app";
import { createKeeper } from "./keeper";

const TOKEN_KEY = "goeats_token";
const SAFE_KEY = "goeats_session";
// Gives the module, never the plugin alone: a plugin returned by an async function is taken for a promise and hangs
const safe = () => import("capacitor-secure-storage-plugin");

const keeper = createKeeper({
  read: async () => {
    const { SecureStoragePlugin: storage } = await safe();
    const { value } = await storage.keys();
    return value.includes(SAFE_KEY) ? (await storage.get({ key: SAFE_KEY })).value : null;
  },
  write: async (value) => void (await (await safe()).SecureStoragePlugin.set({ key: SAFE_KEY, value })),
  clear: async () => {
    const { SecureStoragePlugin: storage } = await safe();
    if ((await storage.keys()).value.includes(SAFE_KEY)) await storage.remove({ key: SAFE_KEY });
  },
  renew: async (refreshToken) => {
    const res = await fetch(`${getBaseApiUrl()}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
      signal: AbortSignal.timeout(15000),
    });
    if (res.status === 401) return null;
    if (!res.ok) throw new Error(`refresh ${res.status}`);
    return res.json();
  },
});

// The web keeps its token as always; the app only in memory
export const getToken = () => (IS_APP ? keeper.token() : localStorage.getItem(TOKEN_KEY));
export const freshToken = async () => (IS_APP ? keeper.fresh() : getToken());
export const startSession = keeper.start;
export const renewSession = keeper.renewIf;

export function saveToken(token: string, refreshToken?: string) {
  if (IS_APP) keeper.save(token, refreshToken).catch(() => {}); // Without the safe it stays signed in until the app closes
  else localStorage.setItem(TOKEN_KEY, token);
}
export function dropToken() {
  if (IS_APP) void keeper.drop();
  else localStorage.removeItem(TOKEN_KEY);
}

// What sign-in sends so the server gives this phone its own key
export async function thisDevice() {
  if (!IS_APP) return {};
  const { Capacitor } = await import("@capacitor/core");
  const platform = Capacitor.getPlatform();
  const model = /Android [\d.]+; ([^;)]+?)(?: Build|\))/.exec(navigator.userAgent)?.[1];
  const label = platform === "ios" ? "iPhone" : model && model !== "K" ? `Teléfono ${model}` : "Teléfono Android";
  return { device: { app: APP, platform, label } };
}
