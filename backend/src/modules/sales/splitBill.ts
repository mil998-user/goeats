import type { Order, OrderItem, Prisma } from "@prisma/client";
import { roundMoney } from "../../utils/validation";

// Separate bills: one person pays part of a table order (23 Dec 2026). The paid part leaves the bill
// as an order of its own, already closed, so its sale, invoice and supplies work like any other.
// A shared dish is divided by its quantity (0.333 pizza), always in whole cents.

export const SPLIT_MAX = 30;

export interface SplitChoice {
  // Equal parts: how many people have not paid yet, counting this one
  shares?: number;
  // Or by dish: all that is left of it, some units, or its part when it is shared among several
  items?: { id: number; quantity?: number; among?: number }[];
}

interface Line {
  id: number;
  price: number;
  quantity: number;
}

export interface TakenLine {
  id: number;
  quantity: number;
  left: number;
}

export interface BillPart {
  taken: TakenLine[];
  total: number;
  everything: boolean; // nothing is left to pay
}

const round6 = (value: number) => Math.round(value * 1e6) / 1e6;
const lineCents = (line: Line) => Math.round(line.price * line.quantity * 100);
const isPeople = (value: unknown, min: number): value is number => Number.isInteger(value) && Number(value) >= min && Number(value) <= SPLIT_MAX;

// Cents that each line puts in an equal part, adding up exactly that part
function shareLines(cents: number[], people: number) {
  const total = cents.reduce((a, b) => a + b, 0);
  const part = Math.round(total / people);
  const exact = cents.map((value) => (total > 0 ? (part * value) / total : 0));
  const parts = exact.map(Math.floor);
  const order = exact.map((_, i) => i).sort((a, b) => exact[b] - parts[b] - (exact[a] - parts[a]));
  const missing = part - parts.reduce((a, b) => a + b, 0);
  for (const i of order.slice(0, missing)) parts[i]++;
  return parts;
}

// What this person pays, or why it can't be divided like that
export function pickPart(lines: Line[], choice: SplitChoice): BillPart | string {
  const cents = lines.map(lineCents);
  const bill = cents.reduce((a, b) => a + b, 0);
  const taken: TakenLine[] = [];
  let total = 0;
  const take = (i: number, value: number) => {
    if (value <= 0) return;
    const price = lines[i].price * 100;
    taken.push({ id: lines[i].id, quantity: round6(value / price), left: round6((cents[i] - value) / price) });
    total += value;
  };

  if (choice?.shares !== undefined && choice.items === undefined) {
    if (!isPeople(choice.shares, 1)) return `Escribe cuántas personas faltan por pagar, hasta ${SPLIT_MAX}.`;
    shareLines(cents, choice.shares).forEach((value, i) => take(i, value));
  } else if (Array.isArray(choice?.items) && choice.items.length > 0 && choice.shares === undefined) {
    if (new Set(choice.items.map((item) => item?.id)).size !== choice.items.length) return "Un plato está repetido.";
    for (const { id, quantity, among } of choice.items) {
      const i = lines.findIndex((line) => line.id === id);
      if (i < 0) return "Uno de los platos ya no está en la cuenta.";
      if (among !== undefined) {
        if (quantity !== undefined || !isPeople(among, 2)) return "Elige entre cuántos se comparte el plato.";
        take(i, Math.round(cents[i] / among));
      } else if (quantity !== undefined) {
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > lines[i].quantity) return "La cantidad elegida no es válida.";
        take(i, Math.round(lines[i].price * quantity * 100));
      } else take(i, cents[i]);
    }
  } else return "Elige qué paga esta persona.";

  if (total <= 0) return "Elige al menos un plato con precio.";
  return { taken, total: total / 100, everything: total === bill };
}

// Moves the paid dishes to an order of their own. What is left of a divided dish gets a new id,
// so a screen that still has the old bill finds out before saving over it
export async function createPart(tx: Prisma.TransactionClient, bill: Order & { items: OrderItem[] }, part: BillPart) {
  const order = await tx.order.create({
    data: {
      type: bill.type,
      status: bill.status,
      tableId: bill.tableId,
      mozoId: bill.mozoId,
      customerName: bill.customerName,
      total: part.total,
      readyAt: bill.readyAt,
      createdAt: bill.createdAt,
      restaurantId: bill.restaurantId,
      splitFromId: bill.id,
    },
  });
  for (const { id, quantity, left } of part.taken) {
    await tx.orderItem.update({ where: { id }, data: { orderId: order.id, quantity } });
    if (left <= 0) continue;
    const { id: _id, ...dish } = bill.items.find((item) => item.id === id)!;
    await tx.orderItem.create({ data: { ...dish, quantity: left } });
  }
  await tx.order.update({ where: { id: bill.id }, data: { total: roundMoney(bill.total - part.total) } });
  return order;
}
