import { KitchenMode, OrderStatus, OrderType } from "@prisma/client";
import type { Server } from "socket.io";
import { prisma } from "../../config/database";
import { tableName, tableNumbers } from "../../utils/tables";
import { cancelOrderAndNotify } from "./orderCancel";

// Orders that were forgotten (review of 30 nov: a table open for 13 days, an accepted
// delivery that never got ready). Times count from when the order was made.
const HOUR = 60 * 60 * 1000;
// An accepted delivery or take-away still not ready: the customer stopped waiting
export const ONLINE_UNFINISHED_LIMIT_H = 3;
// A table order still open: it is never cancelled alone (it may be unpaid food), the restaurant is told
export const TABLE_OPEN_ALERT_H = 4;
// The kitchen screen only shows the work of the last hours; older orders are handled in Pedidos
export const KITCHEN_WINDOW_H = 12;
const WATCH_EVERY_MS = 5 * 60 * 1000;
const TABLE_ALERT_EVERY_MS = 60 * 60 * 1000;

const tableAlertAt = new Map<number, number>();

export function kitchenSince(now = Date.now()) {
  return new Date(now - KITCHEN_WINDOW_H * HOUR);
}

// Text like "13 d", "5 h" or "40 min" for how long an order has been open
export function openFor(createdAt: Date, now = Date.now()) {
  const minutes = Math.max(0, Math.floor((now - createdAt.getTime()) / 60000));
  if (minutes >= 48 * 60) return `${Math.floor(minutes / 1440)} días`;
  if (minutes >= 120) return `${Math.floor(minutes / 60)} h`;
  return `${minutes} min`;
}

export async function cancelUnfinishedOnline(io: Server | undefined, now = Date.now()) {
  // With printed tickets nobody marks "ready": a take-away already charged was handed over
  const handedOver = await prisma.order.findMany({
    where: {
      restaurant: { kitchenMode: KitchenMode.TICKETS },
      type: OrderType.TAKEOUT,
      status: OrderStatus.PREPARING,
      sale: { isNot: null },
      createdAt: { lte: new Date(now - ONLINE_UNFINISHED_LIMIT_H * HOUR) },
    },
    select: { id: true, restaurantId: true },
    take: 50,
  });
  for (const { id, restaurantId } of handedOver) {
    const closed = await prisma.order.updateMany({ where: { id, status: OrderStatus.PREPARING }, data: { status: OrderStatus.DELIVERED } });
    if (closed.count > 0) io?.to(`restaurant-${restaurantId}`).to(`order-${id}`).emit("order-status-updated", { orderId: id, status: OrderStatus.DELIVERED });
  }

  const old = await prisma.order.findMany({
    where: {
      type: { in: [OrderType.DELIVERY, OrderType.TAKEOUT] },
      status: OrderStatus.PREPARING,
      createdAt: { lte: new Date(now - ONLINE_UNFINISHED_LIMIT_H * HOUR) },
    },
    take: 50,
  });
  for (const order of old) {
    await cancelOrderAndNotify(io, order, { by: "unfinished", reason: `no estuvo listo en ${ONLINE_UNFINISHED_LIMIT_H} h` });
  }
  return old.length;
}

export async function warnOpenTables(io: Server | undefined, now = Date.now()) {
  const open = await prisma.order.findMany({
    where: {
      type: OrderType.DINE_IN,
      status: { in: [OrderStatus.PENDING, OrderStatus.PREPARING, OrderStatus.READY] },
      createdAt: { lte: new Date(now - TABLE_OPEN_ALERT_H * HOUR) },
    },
    select: { id: true, restaurantId: true, tableId: true, createdAt: true, table: tableNumbers },
    take: 100,
  });
  const ids = new Set(open.map((order) => order.id));
  for (const id of tableAlertAt.keys()) if (!ids.has(id)) tableAlertAt.delete(id);

  for (const order of open) {
    // One reminder per hour and order, so the restaurant isn't flooded
    if (now - (tableAlertAt.get(order.id) ?? 0) < TABLE_ALERT_EVERY_MS) continue;
    tableAlertAt.set(order.id, now);
    const place = order.table ? tableName(order.table) : "La mesa";
    io?.to(`restaurant-${order.restaurantId}`).emit("waiter-order-notification", {
      type: "ORDER_ATTENTION",
      restaurantId: order.restaurantId,
      orderId: order.id,
      tableId: order.tableId,
      tableName: place,
      title: `${place} abierta hace ${openFor(order.createdAt, now)}`,
      message: `El pedido #${order.id} sigue abierto. Cóbralo o cancélalo en Pedidos para liberar la mesa.`,
      timestamp: new Date(now).toISOString(),
    });
  }
  return open.length;
}

export function startStaleOrdersWatcher(io: Server) {
  const run = () => {
    cancelUnfinishedOnline(io).catch((error) => console.error("[Orders] Could not cancel unfinished orders:", error));
    warnOpenTables(io).catch((error) => console.error("[Orders] Could not warn open tables:", error));
  };
  // First check shortly after start, so a restart doesn't wait the full interval
  setTimeout(run, 20 * 1000).unref();
  const timer = setInterval(run, WATCH_EVERY_MS);
  timer.unref();
  return timer;
}
