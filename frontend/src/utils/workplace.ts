// An owner with branches works in one place at a time. The chosen one goes in the saved user, so every request and
// every screen speaks about it. `home` keeps the central, to go back to it
export interface Place {
  id: number;
  name: string;
  slug: string;
}
interface Worker {
  restaurantId: number | null;
  restaurantName?: string | null;
  restaurantSlug?: string | null;
  home?: Place;
}

export const inBranch = (user?: Worker | null) => !!user?.home && user.home.id !== user.restaurantId;

export function workIn<T extends Worker>(user: T, place: Place): T {
  const home = user.home ?? { id: user.restaurantId as number, name: user.restaurantName ?? "", slug: user.restaurantSlug ?? "" };
  return { ...user, home, restaurantId: place.id, restaurantName: place.name, restaurantSlug: place.slug };
}

// The page loads again: nothing of the other place stays on the screen
export function openPlace(place: Place, path = window.location.pathname + window.location.search) {
  const user = JSON.parse(localStorage.getItem("goeats_user") || "null");
  if (!user) return;
  localStorage.setItem("goeats_user", JSON.stringify(workIn(user, place)));
  window.location.assign(path);
}

// The branch was closed while it was open here: back to the central. false when they already are in it
export function leaveClosedBranch(): boolean {
  const user = JSON.parse(localStorage.getItem("goeats_user") || "null");
  if (!inBranch(user)) return false;
  openPlace(user.home, "/settings?tab=sucursales");
  return true;
}
