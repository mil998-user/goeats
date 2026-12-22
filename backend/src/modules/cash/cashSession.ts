import { Prisma } from "@prisma/client";
import { roundMoney } from "../../utils/validation";
import { isPrepaidOrder } from "../delivery/deliveryMoney";

type Tx = Prisma.TransactionClient;

// The open session of whoever is working; otherwise the newest open one of the restaurant.
// To write in it, call lockRestaurant first: closing the register takes the same lock
export async function findOpenSession(db: Pick<Tx, "cashSession">, restaurantId: number, userId?: number) {
  const where = { status: "OPEN", cashRegister: { restaurantId } };
  const orderBy = { openTime: "desc" } as const;
  const own = userId ? await db.cashSession.findFirst({ where: { ...where, userId }, orderBy }) : null;
  return own ?? db.cashSession.findFirst({ where, orderBy });
}

interface PickedUpOrder {
  id: number;
  restaurantId: number;
  total: number;
  shippingCost: number | null;
  paymentMethodString: string | null;
  providerPayAmount: number | null;
}

// Cash the driver leaves at the restaurant when picking up the food. Once per order.
// With no register open it waits, without a session, for the next one
export async function recordDriverCash(tx: Tx, order: PickedUpOrder, driver: { id: number; name: string }) {
  const amount = isPrepaidOrder(order) ? 0 : roundMoney(order.providerPayAmount ?? order.total - (order.shippingCost || 0));
  if (amount <= 0) return false;
  if (await tx.income.findUnique({ where: { orderId: order.id }, select: { id: true } })) return false;
  const session = await findOpenSession(tx, order.restaurantId);
  await tx.income.create({
    data: {
      orderId: order.id,
      cashSessionId: session?.id ?? null,
      userId: driver.id,
      amount,
      description: `Pedido #${order.id}: pagó el motorizado ${driver.name}`.slice(0, 191),
      restaurantId: order.restaurantId,
    },
  });
  return true;
}
