import { KitchenMode, OrderStatus, OrderType } from "@prisma/client";
import type { Server } from "socket.io";
import { prisma } from "../../config/database";
import { announceTickets, syncKitchenTicket } from "../kitchen/kitchenTickets";

const WATCH_EVERY_MS = 60 * 1000;
const REMIND_AGAIN_MS = 10 * 60 * 1000;
const remindedAt = new Map<number, number>();

// Nobody marks the dishes in the kitchen: the register is asked whether the order is ready.
// It is never marked alone, or a driver would arrive before the food
export async function remindReady(io: Server | undefined, now = Date.now()) {
  const orders = await prisma.order.findMany({
    where: { restaurant: { kitchenMode: KitchenMode.TICKETS }, type: { not: OrderType.DINE_IN }, status: OrderStatus.PREPARING },
    select: {
      id: true, restaurantId: true, customerName: true,
      restaurant: { select: { readyReminderMin: true } },
      kitchenTickets: { select: { createdAt: true }, orderBy: { id: "asc" }, take: 1 },
    },
    take: 500,
  });
  const ids = new Set(orders.map((order) => order.id));
  for (const id of remindedAt.keys()) if (!ids.has(id)) remindedAt.delete(id);
  for (const order of orders) {
    const since = order.kitchenTickets[0]?.createdAt.getTime();
    if (!since || now - since < order.restaurant.readyReminderMin * 60 * 1000) continue;
    if (now - (remindedAt.get(order.id) ?? 0) < REMIND_AGAIN_MS) continue;
    remindedAt.set(order.id, now);
    io?.to(`restaurant-${order.restaurantId}`).emit("waiter-order-notification", {
      type: "ORDER_ATTENTION",
      restaurantId: order.restaurantId,
      orderId: order.id,
      tableName: order.customerName,
      title: `¿Ya está listo el pedido #${order.id}?`,
      message: `${order.customerName} espera hace ${Math.floor((now - since) / 60000)} min. Cuando la comida esté lista, toca "Está listo" en Pedidos.`,
      timestamp: new Date(now).toISOString(),
    });
  }
}

// An order saved at the very moment the owner switched to tickets
export async function printMissing(io: Server | undefined) {
  const orders = await prisma.order.findMany({
    where: { restaurant: { kitchenMode: KitchenMode.TICKETS }, status: OrderStatus.PREPARING, kitchenToldJson: null, items: { some: {} } },
    select: { id: true, restaurantId: true },
    take: 50,
  });
  for (const order of orders) {
    if (await prisma.$transaction((tx) => syncKitchenTicket(tx, order.id))) announceTickets(io, order.restaurantId);
  }
}

export function startPrintWatcher(io: Server) {
  const timer = setInterval(() => {
    remindReady(io).catch((error) => console.error("[Printing] Could not remind the ready orders:", error));
    printMissing(io).catch((error) => console.error("[Printing] Could not print the missing orders:", error));
  }, WATCH_EVERY_MS);
  timer.unref();
  return timer;
}
