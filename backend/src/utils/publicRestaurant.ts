import { RestaurantStatus } from "@prisma/client";

// A restaurant that customers can see and order from: approved, switched on and with its subscription up to date
export const PUBLIC_RESTAURANT = {
  isActive: true,
  planPausedAt: null,
  status: { in: [RestaurantStatus.APPROVED, RestaurantStatus.ACTIVE] },
};
