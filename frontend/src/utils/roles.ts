// The owner, or the manager of a branch: both run the restaurant. Branches, managers and the subscription are only of the owner
export const runsLocal = (role?: string) => role === "RESTAURANT_OWNER" || role === "ENCARGADO";

// Pages for several roles: a manager enters where the owner does, except to order food
export const canEnter = (role: string, allowed: string[]) =>
  allowed.includes(role) || (role === "ENCARGADO" && allowed.includes("RESTAURANT_OWNER") && !allowed.includes("CUSTOMER"));
