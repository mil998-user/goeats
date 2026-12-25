import { IS_APP } from "../platform/app";
import { freshToken, getToken, renewSession } from "../platform/session";
import { leaveClosedBranch } from "./workplace";

export function getBaseApiUrl(): string {
  const envApiUrl = import.meta.env.VITE_API_URL as string | undefined;
  // The app has no server next to it: always the address it was built with
  if (IS_APP) return (envApiUrl ?? "").replace(/\/$/, "");
  // If explicitly configured with a remote external URL (e.g. production https://...), use it
  if (envApiUrl && !envApiUrl.includes("localhost") && !envApiUrl.includes("127.0.0.1") && envApiUrl.startsWith("http")) {
    return envApiUrl.replace(/\/$/, "");
  }

  // In local development (PC or mobile LAN via Vite proxy), use relative /api
  // This avoids CORS, firewall port 5000 blocks, and mismatched IP issues
  return "/api";
}

// A picture the API serves by its address, for <img>
// The photos of the menu are asked to the server; any other one is already a full address
export const pictureUrl = (path: string) => (path.startsWith("/menu/") ? `${getBaseApiUrl()}${path}` : path);

export const SESSION_EXPIRED_EVENT = "goeats:session-expired";
export const PLAN_PAUSED_EVENT = "goeats:plan-paused"; // The restaurant is suspended for not paying

// Login answers 401 for a wrong password; that is not an expired session
const isLoginEndpoint = (endpoint: string) =>
  endpoint.startsWith("/auth/login") || (!IS_APP && endpoint.startsWith("/auth/social-login"));

interface RequestOptions extends RequestInit {
  params?: Record<string, string>;
}

export const OFFLINE_MESSAGE = "No hay conexión con GoEats. Revisa tu internet e inténtalo de nuevo.";

// The restaurant the person is working in
function currentRestaurant(): string | null {
  try {
    return JSON.parse(localStorage.getItem("goeats_user") || "null")?.restaurantId?.toString() ?? null;
  } catch {
    return null;
  }
}

export async function apiRequest(endpoint: string, options: RequestOptions = {}, again = false): Promise<any> {
  const token = await freshToken();
  const restaurantId = currentRestaurant();

  const headers = new Headers(options.headers || {});
  headers.set("Content-Type", "application/json");

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  // Inject current restaurant tenant context if available
  if (restaurantId && !headers.has("x-restaurant-id")) {
    headers.set("x-restaurant-id", restaurantId);
  }

  const baseUrl = getBaseApiUrl();
  let url = `${baseUrl}${endpoint.startsWith("/") ? endpoint : "/" + endpoint}`;
  if (options.params) {
    const searchParams = new URLSearchParams(options.params);
    url += `?${searchParams.toString()}`;
  }

  const config: RequestInit = {
    ...options,
    headers,
  };

  try {
    const response = await fetch(url, config);
    const data = await response.json().catch(() => ({}));

    // The server no longer accepts this session: expired, closed or deleted account
    if (response.status === 401 && token && !isLoginEndpoint(endpoint)) {
      // In the app it may only need renewing; the request is made once more
      const session = IS_APP && !again ? await renewSession(token) : "out";
      if (session === "in") return apiRequest(endpoint, options, true);
      if (session === "offline") throw new Error(OFFLINE_MESSAGE);
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    }

    // The branch open here was closed: back to the central
    if (data.code === "NOT_YOUR_RESTAURANT") leaveClosedBranch();
    if (data.code === "PLAN_PAUSED") window.dispatchEvent(new Event(PLAN_PAUSED_EVENT));

    if (!response.ok) {
      // A proxy without backend answers 502-504
      if (response.status >= 502 && response.status <= 504 && !data.message) throw new Error(OFFLINE_MESSAGE);
      // El codigo deja a la pantalla reaccionar a casos conocidos (por ejemplo ORDER_CHANGED)
      const failure: Error & { code?: string; status?: number; data?: unknown } = new Error(data.message || "Ocurrió un error. Inténtalo de nuevo.");
      failure.code = data.code;
      failure.status = response.status;
      failure.data = data;
      throw failure;
    }

    return data;
  } catch (err: any) {
    // Server unreachable: never invent data or sessions, just say it plainly
    if (err?.name === "TypeError" || /Failed to fetch|NetworkError/i.test(err?.message || "")) {
      throw new Error(OFFLINE_MESSAGE);
    }
    throw err;
  }
}

// Files need the session too, so they can't be a plain link
export async function downloadFile(endpoint: string, fileName: string) {
  const restaurantId = currentRestaurant();
  const response = await fetch(`${getBaseApiUrl()}${endpoint}`, {
    headers: { Authorization: `Bearer ${getToken() ?? ""}`, ...(restaurantId && { "x-restaurant-id": restaurantId }) },
  }).catch(() => {
    throw new Error(OFFLINE_MESSAGE);
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.message || "No se pudo descargar el archivo.");
  }
  if (IS_APP) return (await import("../platform/phone")).saveFile(fileName, await response.blob());
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
