import { Prisma, RestaurantStatus } from "@prisma/client";

// A restaurant that customers can see and order from: approved, switched on and with its subscription up to date
const WORKING = {
  isActive: true,
  planPausedAt: null,
  status: { in: [RestaurantStatus.APPROVED, RestaurantStatus.ACTIVE] },
} satisfies Prisma.RestaurantWhereInput;
// A branch closes with its central
export const PUBLIC_RESTAURANT = { ...WORKING, OR: [{ parentId: null }, { parent: { is: WORKING } }] } satisfies Prisma.RestaurantWhereInput;
