import { KitchenTicketKind, OrderItemStatus, OrderStatus, OrderType, Prisma } from "@prisma/client";
import type { Server } from "socket.io";
import { tableName, tableNumbers } from "../../utils/tables";
import { diffKitchen, ticketKind, type TicketLine } from "./ticketDiff";

// Kitchen that only works with printed tickets (24 Dec 2026).
// Each order remembers what its kitchen already received. Every change compares it with the dishes the order has now,
// inside the same transaction, so a saved order always leaves its ticket and nothing is printed twice.

type Tx = Prisma.TransactionClient;
interface Told { note: string | null; lines: TicketLine[] }
interface OrderRow {
  id: number;
  type: OrderType;
  status: OrderStatus;
  tableId: number | null;
  customerName: string;
  comments: string | null;
  kitchenToldJson: string | null;
}
export interface TicketData {
  type: OrderType;
  tableName: string | null;
  customerName: string;
  note: string | null;
  items: TicketLine[];
  voided: TicketLine[];
  movedFrom?: string;
}

// Charging with a discount writes its reason in the order: the kitchen has nothing to do with it
const kitchenNote = (comments: string | null) => comments?.replace(/(^| · )Descuento \$[\s\S]*$/, "").trim() || null;
const readTold = (row: OrderRow): Told | null => (row.kitchenToldJson ? JSON.parse(row.kitchenToldJson) : null);

export async function usesTickets(tx: Tx, orderId: number) {
  const order = await tx.order.findUnique({ where: { id: orderId }, select: { restaurant: { select: { kitchenMode: true } } } });
  return order?.restaurant.kitchenMode === "TICKETS";
}

// Locked and up to date, even when another phone changed the order a moment ago
async function lockOrder(tx: Tx, id: number) {
  const [row] = await tx.$queryRaw<OrderRow[]>`
    SELECT id, type, status, tableId, customerName, comments, kitchenToldJson FROM \`Order\` WHERE id = ${id} FOR UPDATE`;
  return row ? { ...row, id: Number(row.id), tableId: row.tableId === null ? null : Number(row.tableId) } : null;
}

async function saveTold(tx: Tx, id: number, told: Told | null) {
  await tx.$executeRaw`UPDATE \`Order\` SET kitchenToldJson = ${told && JSON.stringify(told)} WHERE id = ${id}`;
}

type DishRow = Omit<TicketLine, "name" | "variant"> & { status: OrderItemStatus };
async function readDishes(tx: Tx, orderId: number, isNew = false): Promise<(TicketLine & { status: OrderItemStatus })[]> {
  // An order just created is only known to this transaction; locking its range would hold back other new orders
  const rows: DishRow[] = isNew
    ? await tx.orderItem.findMany({ where: { orderId }, orderBy: { id: "asc" } })
    : await tx.$queryRaw<DishRow[]>`
        SELECT variantId, quantity, comments, choices, forTable, status FROM OrderItem WHERE orderId = ${orderId} ORDER BY id LOCK IN SHARE MODE`;
  const variants = await tx.menuItemVariant.findMany({
    where: { id: { in: rows.map((r) => Number(r.variantId)) } },
    select: { id: true, name: true, menuItem: { select: { name: true } } },
  });
  return rows.map((row) => {
    const variant = variants.find((v) => v.id === Number(row.variantId));
    return {
      variantId: Number(row.variantId),
      name: variant?.menuItem.name ?? "Plato",
      variant: variant?.name ?? null,
      quantity: Number(row.quantity),
      comments: row.comments,
      choices: row.choices,
      forTable: row.forTable,
      status: row.status,
    };
  });
}
const toLines = (dishes: Awaited<ReturnType<typeof readDishes>>): TicketLine[] => dishes.map(({ status: _status, ...line }) => line);

async function readTableName(tx: Tx, row: OrderRow) {
  if (row.type !== OrderType.DINE_IN || !row.tableId) return null;
  const table = await tx.table.findUnique({ where: { id: row.tableId }, ...tableNumbers });
  return table && tableName(table);
}

// One printer per restaurant for now; it is created the first time it is needed
export async function getPrinter(tx: Tx, restaurantId: number) {
  return (
    (await tx.printer.findFirst({ where: { restaurantId }, orderBy: { id: "asc" } })) ??
    (await tx.printer.create({ data: { name: "Impresora de comandas", restaurantId } }))
  );
}

export const jobWithTicket = { include: { ticket: true } } satisfies Prisma.PrintJobDefaultArgs;

export async function createTicket(
  tx: Tx,
  restaurantId: number,
  ticket: { kind: KitchenTicketKind; orderId: number | null; data: TicketData; isCopy?: boolean }
) {
  const printer = await getPrinter(tx, restaurantId);
  const { id: ticketId } = await tx.kitchenTicket.create({
    data: { kind: ticket.kind, orderId: ticket.orderId, dataJson: JSON.stringify(ticket.data) },
  });
  return tx.printJob.create({ data: { ticketId, printerId: printer.id, isCopy: ticket.isCopy ?? false }, ...jobWithTicket });
}

async function printOrder(tx: Tx, row: OrderRow, kind: KitchenTicketKind, extra: Partial<TicketData> & { isCopy?: boolean } = {}) {
  const { isCopy, ...data } = extra;
  const { restaurantId } = await tx.order.findUniqueOrThrow({ where: { id: row.id }, select: { restaurantId: true } });
  const base = { type: row.type, tableName: await readTableName(tx, row), customerName: row.customerName, note: kitchenNote(row.comments), items: [], voided: [] };
  return createTicket(tx, restaurantId, { kind, orderId: row.id, isCopy, data: { ...base, ...data } });
}

// Tells the kitchen what changed in an order since the last time. Returns true when there is a new ticket.
// Does nothing in restaurants with a kitchen screen, or while the order still waits for the register
export async function syncKitchenTicket(tx: Tx, orderId: number, { isNew = false } = {}) {
  if (!(await usesTickets(tx, orderId))) return false;
  const row = await lockOrder(tx, orderId);
  if (!row || row.status === OrderStatus.PENDING) return false;
  const told = readTold(row);
  const wanted = row.status === OrderStatus.CANCELLED ? [] : toLines(await readDishes(tx, orderId, isNew));
  const { added, voided } = diffKitchen(told?.lines ?? [], wanted);
  const note = kitchenNote(row.comments);
  const newNote = !!told && !!note && note !== told.note && row.status !== OrderStatus.CANCELLED;
  const kind = ticketKind(!told, added.length, voided.length) ?? (newNote ? KitchenTicketKind.CHANGE : null);
  if (!kind) return false;
  await saveTold(tx, orderId, { note, lines: wanted });
  await printOrder(tx, row, kind, { items: added, voided });
  return true;
}

// The dishes of a bill moved without anything to cook or stop cooking: someone paid a part
export async function keepKitchenUpToDate(tx: Tx, orderId: number) {
  const row = await lockOrder(tx, orderId);
  if (row?.kitchenToldJson) await saveTold(tx, orderId, { note: kitchenNote(row.comments), lines: toLines(await readDishes(tx, orderId)) });
}

// Several bills became one: the kitchen already had the dishes of each
export async function joinKitchenBills(tx: Tx, targetId: number, otherIds: number[]) {
  if (!(await usesTickets(tx, targetId))) return false;
  const lines: TicketLine[] = [];
  let known = false;
  for (const id of [targetId, ...otherIds]) {
    const row = await lockOrder(tx, id);
    const told = row && readTold(row);
    if (!told) continue;
    known = true;
    lines.push(...told.lines);
    if (id !== targetId) await saveTold(tx, id, null);
  }
  const target = await lockOrder(tx, targetId);
  if (known) await saveTold(tx, targetId, { note: kitchenNote(target!.comments), lines });
  return syncKitchenTicket(tx, targetId);
}

// The dishes go to another table. Only if the kitchen already has the order
export async function addMoveTicket(tx: Tx, orderId: number, movedFrom: string) {
  if (!(await usesTickets(tx, orderId))) return false;
  const row = await lockOrder(tx, orderId);
  if (!row?.kitchenToldJson || row.status !== OrderStatus.PREPARING) return false;
  await printOrder(tx, row, KitchenTicketKind.MOVE, { movedFrom, note: null });
  return true;
}

// The whole order again, marked as a copy. Null when the kitchen has not received it yet
export async function copyTicket(tx: Tx, orderId: number) {
  const row = await lockOrder(tx, orderId);
  const told = row && readTold(row);
  return told ? printOrder(tx, row, KitchenTicketKind.NEW, { items: told.lines, isCopy: true }) : null;
}

// The owner stops using the kitchen screen: what is still to be cooked is printed, what is ready is not
export async function startTickets(tx: Tx, restaurantId: number) {
  let sent = 0;
  const orders = await tx.order.findMany({
    where: { restaurantId, status: { in: [OrderStatus.PREPARING, OrderStatus.READY] } },
    select: { id: true },
    orderBy: { id: "asc" },
  });
  for (const { id } of orders) {
    const row = await lockOrder(tx, id);
    if (!row || (row.status !== OrderStatus.PREPARING && row.status !== OrderStatus.READY)) continue;
    const dishes = await readDishes(tx, id);
    const cooked = toLines(dishes.filter((d) => row.status === OrderStatus.READY || d.status === OrderItemStatus.READY || d.status === OrderItemStatus.SERVED));
    await saveTold(tx, id, cooked.length > 0 ? { note: kitchenNote(row.comments), lines: cooked } : null);
    if (await syncKitchenTicket(tx, id)) sent++;
  }
  return sent;
}

// Back to the kitchen screen: nothing waits to be printed any more
export async function stopTickets(tx: Tx, restaurantId: number) {
  await tx.printJob.updateMany({ where: { printer: { restaurantId }, status: { in: ["WAITING", "SENT"] } }, data: { status: "DISCARDED", doneAt: new Date() } });
  await tx.$executeRaw`UPDATE \`Order\` SET kitchenToldJson = NULL WHERE restaurantId = ${restaurantId} AND kitchenToldJson IS NOT NULL`;
  return 0;
}

export function announceTickets(io: Server | undefined, restaurantId: number) {
  io?.to(`restaurant-${restaurantId}`).emit("print-jobs-changed", { restaurantId });
}
