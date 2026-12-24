export type AppId = "goeats" | "socios";

const older = (a: number[], b: number[]) => {
  const at = [0, 1, 2].find((i) => (a[i] || 0) !== (b[i] || 0));
  return at !== undefined && (a[at] || 0) < (b[at] || 0);
};
export const isOlder = (version: string, than: string) => older(version.split(".").map(Number), than.split(".").map(Number));

// Where this person should go instead, or null if this is the right app
export function roleProblem(app: AppId, role: string): AppId | "web" | null {
  if (role === "SUPER_ADMIN") return "web";
  const right: AppId = role === "CUSTOMER" ? "goeats" : "socios";
  return right === app ? null : right;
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
