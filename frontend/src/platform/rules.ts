export type AppId = "goeats" | "socios";

const older = (a: number[], b: number[]) => {
  const at = [0, 1, 2].find((i) => (a[i] || 0) !== (b[i] || 0));
  return at !== undefined && (a[at] || 0) < (b[at] || 0);
};
export const isOlder = (version: string, than: string) => older(version.split(".").map(Number), than.split(".").map(Number));

// Where this person should go instead, or null if this is the right app
export function roleProblem(app: AppId, role: string): AppId | "web" | null {
  if (role === "SUPER_ADMIN") return "web";
  if (app === "goeats") return ["CUSTOMER", "RESTAURANT_OWNER", "MOTORIZADO"].includes(role) ? null : "socios"; // Owners and couriers order too
  return role === "CUSTOMER" ? "goeats" : null;
}

// A link that opened the app: only pages of GoEats meant for it
export function pathFromLink(link: string, webUrl: string): string | null {
  try {
    const url = new URL(link);
    if (url.origin !== new URL(webUrl).origin) return null;
    return /^\/(r\/|customer\/dashboard$)/.test(url.pathname) ? url.pathname + url.search : null;
  } catch {
    return null;
  }
}

// A new order rings for 20 seconds when it arrives and at minutes 1, 3 and 5, like the notices of the server
export const ringsNow = (waitedMs: number) => [0, 1, 3, 5].some((minute) => waitedMs >= minute * 60000 && waitedMs < minute * 60000 + 20000);

// The names each brand gives to its battery saver
export function careSteps(brand: string): string[] {
  const free = "Toca Batería y elige Sin restricciones.";
  if (/xiaomi|redmi|poco/i.test(brand)) return [free, "Activa Inicio automático.", "En la lista de aplicaciones recientes, mantén presionada GoEats Socios y toca el candado."];
  if (/samsung/i.test(brand)) return [free, "En Ajustes, Batería, Límites de uso en segundo plano, saca GoEats Socios de las aplicaciones en suspensión."];
  if (/huawei|honor/i.test(brand)) return ["En Ajustes, Batería, Inicio de aplicaciones, apaga lo automático de GoEats Socios.", "Deja activadas las tres opciones que aparecen."];
  return [free, "Si tu teléfono tiene inicio automático, actívalo para GoEats Socios."];
}
