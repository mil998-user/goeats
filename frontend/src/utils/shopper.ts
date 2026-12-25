import { APP, IS_APP } from "../platform/app";
import type { User } from "../context/AuthContext";

// One account, two modes: the owner of a restaurant and the courier also order food with the same user.
// Keep the roles equal to SHOPPERS in the server (utils/shoppers.ts)
export const SHOPPERS = ["CUSTOMER", "RESTAURANT_OWNER", "MOTORIZADO"];

// GoEats Socios is only for work
export const canShop = (role?: string) => !!role && SHOPPERS.includes(role) && !(IS_APP && APP === "socios");

const WORK: Record<string, { to: string; label: string; short: string }> = {
  RESTAURANT_OWNER: { to: "/reports", label: "Volver a mi local", short: "Mi local" },
  ENCARGADO: { to: "/reports", label: "Volver a mi local", short: "Mi local" },
  MOTORIZADO: { to: "/delivery", label: "Volver a mis entregas", short: "Entregas" },
};
// Where someone who is ordering goes back to work
export const workPlace = (role?: string) => (role ? WORK[role] : undefined);

// Pages to order, apart from the ones of the panel (/customer/...)
const isOrdering = (path: string) => ["/", "/restaurants", "/plus"].includes(path) || path.startsWith("/r/");
export const isShopPath = (path: string) => path.startsWith("/customer/") || isOrdering(path);

// The GoEats app only orders: there the owner and the courier are one more customer, without their work screens
export const forThisApp = <T extends Pick<User, "role">>(user: T): T =>
  IS_APP && APP === "goeats" && canShop(user.role) ? { ...user, role: "CUSTOMER", restaurantName: null, restaurantSlug: null } : user;
