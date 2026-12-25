import { RestaurantStatus, Role } from "@prisma/client";
import { prisma } from "../config/database";

// A branch is a restaurant with a parent: its central. The account of the owner belongs to the central,
// and with it they work in any of its branches. Everyone else only works in their own restaurant

const CLOSED: RestaurantStatus[] = [RestaurantStatus.REJECTED, RestaurantStatus.SUSPENDED];
interface Open {
  isActive: boolean;
  status: RestaurantStatus;
}

export const openFields = { isActive: true, status: true, planPausedAt: true, parent: { select: { isActive: true, status: true, planPausedAt: true } } } as const;

// Rejected, suspended or switched off, itself or its central
export const isClosed = (restaurant: Open & { parent?: Open | null }) =>
  [restaurant, restaurant.parent].some((place) => !!place && (!place.isActive || CLOSED.includes(place.status)));

export const isPaused = (restaurant: { planPausedAt: Date | null; parent?: { planPausedAt: Date | null } | null }) =>
  !!(restaurant.planPausedAt || restaurant.parent?.planPausedAt);

interface Worker {
  role: Role;
  restaurantId: number | null;
}

// The restaurant this person works in when they ask for `wanted`. null: it is not theirs, or it is closed
export async function workingRestaurant(user: Worker, wanted: number): Promise<number | null> {
  if (!user.restaurantId || user.role === Role.CUSTOMER || user.role === Role.MOTORIZADO) return null;
  if (wanted === user.restaurantId) return wanted;
  if (user.role !== Role.RESTAURANT_OWNER || !Number.isInteger(wanted) || wanted <= 0) return null;
  const branch = await prisma.restaurant.findFirst({
    where: { id: wanted, parentId: user.restaurantId, isActive: true, status: { notIn: CLOSED } },
    select: { id: true },
  });
  return branch?.id ?? null;
}

// Who answers for a restaurant: its owner; in a branch, its manager and, without one, the owner of the central
export async function findContact(restaurantId: number) {
  const people = { where: { role: { in: [Role.RESTAURANT_OWNER, Role.ENCARGADO] }, isActive: true }, orderBy: { id: "asc" as const }, take: 1, select: { id: true, name: true, email: true, phone: true } };
  const restaurant = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { users: people, parent: { select: { users: people } } } });
  return restaurant?.users[0] ?? restaurant?.parent?.users[0] ?? null;
}
