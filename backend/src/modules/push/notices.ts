import { OrderStatus, OrderType } from "@prisma/client";
import type { PushNotice } from "./pushQueue";

// What each change of an order tells, and to whom. No database and no sending here.
// The text shows on a locked screen: never an address, a phone, a reason or the delivery code.
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

export interface OrderNow {
  id: number;
  type: OrderType;
  status: OrderStatus;
  customerId: number | null;
  deliveryDriverId: number | null;
  pickedUpAt: Date | null;
  mozoId: number | null; // Empty when the customer made the order
  restaurantId: number;
  restaurantName: string;
  withScreen: boolean; // The kitchen uses the screen, not printed tickets
  table: { id: number; name: string } | null;
  cancelNote: string | null;
}
export interface OrderBefore {
  status: string;
  driverId: number | null;
  pickedUp: boolean;
}
export type Audience =
  | { to: "customer" | "driver"; userId: number }
  | { to: "waiter"; userId: number | null }
  | { to: "register" | "kitchen" | "drivers-near" | "drivers-online"; userId?: undefined };
export type OrderNotice = PushNotice & { afterMs: number; audience: Audience };

export const stateOf = (order: Pick<OrderNow, "status" | "deliveryDriverId" | "pickedUpAt">) =>
  `${order.status}|${order.deliveryDriverId ?? ""}|${order.pickedUpAt ? 1 : ""}`;
export function readState(state: string): OrderBefore {
  const [status, driver, picked] = state.split("|");
  return { status, driverId: driver ? Number(driver) : null, pickedUp: picked === "1" };
}

export function noticesFor(before: OrderBefore | null, now: OrderNow): OrderNotice[] {
  const list: OrderNotice[] = [];
  const place = now.restaurantName.trim().slice(0, 60).trim();
  const number = `Pedido #${now.id}`;
  const urls = {
    customer: "/customer/dashboard?tab=orders", register: "/orders", kitchen: "/kitchen", driver: "/delivery",
    waiter: now.table ? `/pos?tableId=${now.table.id}` : "/pos",
  };
  const add = (audience: Audience, kind: string, title: string, body: string, ttlMs: number, extra: { afterMs?: number; key?: string } = {}) => {
    const url = audience.to.startsWith("drivers") ? urls.driver : urls[audience.to as keyof typeof urls];
    list.push({ audience, kind, title, body, url, ttlMs, afterMs: extra.afterMs ?? 0, key: `order:${now.id}:${extra.key ?? kind}` });
  };
  const isNew = before === null;
  const became = (status: OrderStatus) => now.status === status && before?.status !== status;
  const atTable = now.type === "DINE_IN";
  const customer: Audience | null = now.customerId && !atTable ? { to: "customer", userId: now.customerId } : null;
  const kindOfOrder = now.type === "TAKEOUT" ? "para llevar" : "a domicilio";
  const table = now.table?.name ?? "Mesa";

  if (isNew && customer && now.status === "PENDING") {
    // Insists until someone answers; each one ends when the next begins, so they never pile up
    const at = [0, 1, 3, 5, 15];
    at.slice(0, -1).forEach((minute, i) =>
      add({ to: "register" }, "new-order", "Pedido nuevo", `${number} ${kindOfOrder}. ${i === 0 ? "Acéptalo o recházalo." : "Sigue esperando tu respuesta."}`, (at[i + 1] - minute) * MINUTE, { afterMs: minute * MINUTE, key: `new-order:${minute}` })
    );
  }
  const working = now.status === "PENDING" || now.status === "PREPARING";
  if (isNew && customer && now.status === "PREPARING") add({ to: "register" }, "new-order-accepted", "Pedido nuevo", `${number} ${kindOfOrder}, ya aceptado.`, 15 * MINUTE);
  if (isNew && atTable && now.mozoId === null && working) {
    add({ to: "waiter", userId: null }, "table-order", `Pedido desde ${table}`, `${number}. Lo pidió el cliente con el QR.`, 15 * MINUTE);
    add({ to: "register" }, "table-order", `Pedido desde ${table}`, `${number}. Lo pidió el cliente con el QR.`, 15 * MINUTE);
  }
  if (became("PREPARING") && (isNew || before?.status === "PENDING")) {
    if (customer) add(customer, "accepted", "Tu pedido fue aceptado", `${place} ya lo está preparando.`, HOUR);
    if (now.withScreen) add({ to: "kitchen" }, "cook", "Pedido nuevo en cocina", atTable ? `${number}, ${table}.` : `${number} ${kindOfOrder}.`, 15 * MINUTE);
  }
  if (became("READY")) {
    if (customer && now.type === "TAKEOUT") add(customer, "pick-up", "Tu pedido está listo", `Ya puedes retirarlo en ${place}.`, HOUR);
    if (atTable) add({ to: "waiter", userId: now.mozoId }, "serve", `${table}: pedido listo`, `${number}. Ya se puede servir.`, 15 * MINUTE);
    if (now.type === "DELIVERY" && !now.deliveryDriverId) {
      // After a driver gave it back it is offered again, with another key
      const key = `offer:${before?.driverId ?? 0}`;
      add({ to: "drivers-near" }, "offer", "Pedido disponible cerca", `Retiro en ${place}.`, 10 * MINUTE, { key });
      add({ to: "drivers-online" }, "offer", "Pedido disponible", `Retiro en ${place}.`, 10 * MINUTE, { key, afterMs: MINUTE });
      add({ to: "register" }, "no-driver", "Pedido sin motorizado", `${number} lleva 10 minutos listo. GoEats sigue buscando.`, HOUR, { key: `no-driver:${before?.driverId ?? 0}`, afterMs: 10 * MINUTE });
    }
  }
  if (now.status === "DELIVERING" && customer) {
    if (now.pickedUpAt && !(before?.pickedUp && before.status === "DELIVERING")) add(customer, "on-the-way", "Tu pedido va en camino", "Ten a mano tu código de entrega.", HOUR);
    else if (!now.pickedUpAt && now.deliveryDriverId && before?.driverId !== now.deliveryDriverId) {
      add(customer, "driver", "Ya tienes motorizado", `Va a retirar tu pedido en ${place}.`, HOUR, { key: `driver:${now.deliveryDriverId}` });
    }
  }
  if (became("DELIVERED") && !isNew && customer) {
    add(customer, "delivered", now.type === "TAKEOUT" ? "Pedido retirado" : "Pedido entregado", "¡Buen provecho!", HOUR);
    add(customer, "rate", "¿Cómo estuvo tu pedido?", `Califica a ${place}.`, 3 * HOUR, { afterMs: 15 * MINUTE });
  }
  if (became("CANCELLED")) {
    const byCustomer = !!now.cancelNote?.startsWith("Cancelado por el cliente");
    if (customer && !byCustomer) add(customer, "cancelled", "Pedido cancelado", `Mira el motivo del pedido #${now.id} en Mis pedidos.`, 6 * HOUR);
    // Cancelled before the register heard of it: nothing to tell there
    if (byCustomer && !isNew) add({ to: "register" }, "cancelled", "Pedido cancelado", `El cliente canceló el pedido #${now.id}.`, 30 * MINUTE);
    const driverId = before?.driverId ?? now.deliveryDriverId;
    if (driverId) add({ to: "driver", userId: driverId }, "cancelled", "Pedido cancelado", `${number} de ${place}. Ya no lo lleves.`, HOUR);
  }
  return list;
}
