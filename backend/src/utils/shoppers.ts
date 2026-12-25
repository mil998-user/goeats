import { Role } from "@prisma/client";

// One account, two modes: the owner of a restaurant and the courier also order food as customers with the same user.
// The staff (register, waiter, kitchen) use accounts of the restaurant, so they don't
export const SHOPPERS: Role[] = [Role.CUSTOMER, Role.RESTAURANT_OWNER, Role.MOTORIZADO];
export const canShop = (role: Role | undefined) => !!role && SHOPPERS.includes(role);

// An owner can order at their own restaurant, but their stars there would not be the opinion of a customer
export const isOwnPlace = (customer: { restaurantId: number | null } | null | undefined, restaurant: { id: number; parentId: number | null }) =>
  !!customer?.restaurantId && [restaurant.id, restaurant.parentId].includes(customer.restaurantId);
