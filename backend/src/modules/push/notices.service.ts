import { Prisma, PushMessage, Role } from "@prisma/client";
import { prisma } from "../../config/database";
import { getActiveDeliveryRate, DRIVER_MAX_ORDERS } from "../delivery/delivery.controller";
import { getDriverDistanceKm, LOCATION_FRESH_MS } from "../delivery/dispatch";
import { tableName, tableWithGroup } from "../../utils/tables";
import { Audience, noticesFor, OrderNow, readState, stateOf } from "./notices";
import { enqueuePush, PushNotice, sendDue, startPushQueue } from "./pushQueue";
import { pushReady } from "./pushSender";
import { isOwnPlace } from "../../utils/shoppers";

const MINUTE = 60 * 1000;
const CHECK_EVERY_MS = 2000;
// A change saved by a slow transaction shows up a little later than its own time
const OVERLAP_MS = 30 * 1000;
const START_FROM_MS = 10 * MINUTE;

type Db = Prisma.TransactionClient;

const people = async (db: Db, restaurantId: number, roles: Role[]) =>
  (await db.user.findMany({ where: { restaurantId, role: { in: roles }, isActive: true }, select: { id: true } })).map((user) => user.id);

export const REGISTER: Role[] = [Role.CAJERO, Role.RESTAURANT_OWNER, Role.ENCARGADO];

// Drivers connected in the last minutes and with room for one more order
async function driversFor(db: Db, restaurantId: number, onlyNear: boolean, customerId: number | null) {
  const [restaurant, rate, drivers] = await Promise.all([
    db.restaurant.findUnique({ where: { id: restaurantId }, select: { mapLatitude: true, mapLongitude: true } }),
    getActiveDeliveryRate(),
    db.user.findMany({
      where: { role: Role.MOTORIZADO, isActive: true, lastLocationAt: { gte: new Date(Date.now() - LOCATION_FRESH_MS) } },
      select: { id: true, lastLat: true, lastLng: true, lastLocationAt: true, _count: { select: { driverOrders: { where: { status: "DELIVERING" } } } } },
      take: 500,
    }),
  ]);
  const free = drivers.filter((driver) => driver.id !== customerId && driver._count.driverOrders < DRIVER_MAX_ORDERS);
  if (!onlyNear || restaurant?.mapLatitude == null || restaurant.mapLongitude == null) return free.map((driver) => driver.id);
  const order = { readyAt: null, updatedAt: new Date(), restaurant };
  return free.filter((driver) => (getDriverDistanceKm(order, driver) ?? Infinity) <= rate.dispatchRadiusKm).map((driver) => driver.id);
}

async function whoIs(db: Db, audience: Audience, restaurantId: number, customerId: number | null): Promise<number[]> {
  switch (audience.to) {
    case "customer":
    case "driver":
      return [audience.userId];
    case "register":
      return people(db, restaurantId, REGISTER);
    case "kitchen":
      return people(db, restaurantId, [Role.PRODUCCION]);
    case "waiter": {
      const waiters = await people(db, restaurantId, [Role.MOZO]);
      return audience.userId && waiters.includes(audience.userId) ? [audience.userId] : waiters;
    }
    default:
      return driversFor(db, restaurantId, audience.to === "drivers-near", customerId);
  }
}

const seen = new Map<number, string>();
let since = 0;

const orderFields = {
  id: true, type: true, status: true, customerId: true, deliveryDriverId: true, pickedUpAt: true, mozoId: true, restaurantId: true,
  deliveryObservation: true, createdAt: true, table: tableWithGroup, restaurant: { select: { name: true, kitchenMode: true, parentId: true, _count: { select: { branches: true } } } },
} satisfies Prisma.OrderSelect;
type OrderRow = Prisma.OrderGetPayload<{ select: typeof orderFields }>;

// The long sound of a new order stops when a silent notice takes its place, so it goes only to the tablets that rang
async function quietNewOrder(db: Db, orderId: number) {
  const rang = await db.pushMessage.findMany({
    where: { kind: "new-order", status: "SENT", dedupeKey: { startsWith: `order:${orderId}:new-order:` }, device: { app: "socios", platform: "android" } },
    select: { device: { select: { id: true, userId: true } } },
    distinct: ["deviceId"],
  });
  for (const { device } of rang) {
    await enqueuePush([device.userId], { kind: "answered", key: `order:${orderId}:new-order:done`, title: `Pedido #${orderId}`, body: "Ya no espera respuesta.", url: "/orders", ttlMs: 5 * MINUTE }, db, device.id);
  }
}

async function tellOrder(row: OrderRow, now: number) {
  const state = stateOf(row);
  const order: OrderNow = {
    ...row, restaurantName: row.restaurant.name, withScreen: row.restaurant.kitchenMode !== "TICKETS",
    table: row.table ? { id: row.table.id, name: tableName(row.table) } : null, cancelNote: row.deliveryObservation,
  };
  await prisma.$transaction(async (tx) => {
    const saved = await tx.orderPushState.findUnique({ where: { orderId: row.id } });
    if (saved?.state === state) return;
    // Only one server tells each change
    if (saved) {
      const mine = await tx.orderPushState.updateMany({ where: { orderId: row.id, state: saved.state }, data: { state } });
      if (mine.count === 0) return;
    } else {
      const mine = await tx.orderPushState.createMany({ data: { orderId: row.id, state }, skipDuplicates: true });
      // An old order seen for the first time tells nothing
      if (mine.count === 0 || now - row.createdAt.getTime() > START_FROM_MS) return;
    }
    const { parentId } = row.restaurant;
    for (const { audience, ...notice } of noticesFor(saved ? readState(saved.state) : null, order)) {
      // With branches, a notice for the register opens the place it belongs to
      if (audience.to === "register" && (parentId || row.restaurant._count.branches > 0)) notice.url += `${notice.url.includes("?") ? "&" : "?"}local=${row.restaurantId}`;
      const reached = await whoIs(tx, audience, row.restaurantId, row.customerId);
      await enqueuePush(reached, notice, tx);
      // A branch without anybody at the register: its owner finds out
      if (audience.to === "register" && reached.length === 0 && parentId) {
        await enqueuePush(await people(tx, parentId, [Role.RESTAURANT_OWNER]), { ...notice, title: `${row.restaurant.name}: ${notice.title}` }, tx);
      }
    }
    if (saved && readState(saved.state).status === "PENDING" && row.status !== "PENDING") await quietNewOrder(tx, row.id);
  });
  seen.set(row.id, state);
}

// Every change of an order leaves its mark in updatedAt, whatever screen or timer made it. One place looks at them all,
// so a problem with the notices never touches the order itself
export async function readOrderChanges(now = Date.now()) {
  const from = new Date((since || now - START_FROM_MS) - (since ? OVERLAP_MS : 0));
  const orders = await prisma.order.findMany({
    where: { updatedAt: { gte: from }, mergedIntoId: null, splitFromId: null },
    select: orderFields,
    orderBy: { updatedAt: "asc" },
    take: 1000,
  });
  // One order with a problem does not leave the rest without notices
  for (const row of orders) {
    if (seen.get(row.id) === stateOf(row)) continue;
    await tellOrder(row, now).catch((error) => console.error(`[Push] Could not save the notices of order ${row.id}:`, error));
  }
  since = now;
  if (seen.size > 5000) for (const id of [...seen.keys()].slice(0, 2500)) seen.delete(id);
  if (orders.length > 0) await sendDue();
}

// Looked at again right before sending: an order already accepted stops insisting
export async function isStillNeeded(message: PushMessage) {
  const orderId = Number(/^order:(\d+):/.exec(message.dedupeKey)?.[1]);
  if (!orderId || message.kind === "cancelled" || message.kind === "answered") return true;
  const order = await prisma.order.findUnique({ where: { id: orderId }, select: { status: true, deliveryDriverId: true, restaurant: { select: { id: true, parentId: true } }, customer: { select: { restaurantId: true } }, rating: { select: { restaurantStars: true } } } });
  if (!order) return false;
  if (message.kind === "new-order") return order.status === "PENDING";
  if (message.kind === "offer" || message.kind === "no-driver") return order.status === "READY" && !order.deliveryDriverId;
  if (message.kind === "rate") return order.status === "DELIVERED" && order.rating?.restaurantStars == null && !isOwnPlace(order.customer, order.restaurant);
  return order.status !== "CANCELLED";
}

// For what does not come from an order. Never makes the caller wait or fail
function tell(who: () => Promise<number[]> | number[], notice: PushNotice) {
  if (!pushReady()) return;
  (async () => {
    await enqueuePush(await who(), notice);
    await sendDue();
  })().catch((error) => console.error(`[Push] Could not save the notice ${notice.kind}:`, error));
}

export const pushToUser = (userId: number | null | undefined, notice: PushNotice) => {
  if (userId) tell(() => [userId], notice);
};
export const pushToStaff = (restaurantId: number, roles: Role[], notice: PushNotice) => tell(() => people(prisma, restaurantId, roles), notice);

export async function sendTestNotice(deviceId: number) {
  const device = await prisma.device.findUnique({ where: { id: deviceId }, select: { userId: true } });
  if (!device) return null;
  const key = `test:${Date.now()}`;
  await enqueuePush([device.userId], { kind: "test", key, title: "Aviso de prueba", body: "Los avisos de GoEats llegan a este aparato.", url: "/aparatos", ttlMs: 2 * MINUTE }, prisma, deviceId);
  const saved = await prisma.pushMessage.findUnique({ where: { dedupeKey: `${key}:${deviceId}` }, select: { id: true } });
  if (saved) void sendDue();
  return saved?.id ?? null;
}

export function startPushNotices() {
  startPushQueue(isStillNeeded);
  if (!pushReady()) return;
  let busy = false;
  setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await readOrderChanges();
    } catch (error) {
      console.error("[Push] Could not read the order changes:", error);
    } finally {
      busy = false;
    }
  }, CHECK_EVERY_MS).unref();
}
