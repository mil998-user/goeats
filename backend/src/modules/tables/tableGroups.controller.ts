import { Request, Response, NextFunction } from "express";
import { OrderItemStatus, OrderStatus, OrderType, Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { lockOpenBills, OPEN_TABLE_STATUSES, releaseTable, tableName, tableNumbers } from "../../utils/tables";
import { addMoveTicket, announceTickets, joinKitchenBills } from "../kitchen/kitchenTickets";
import { ORDER_NOTE_MAX } from "../../utils/takeAway";
import { roundMoney } from "../../utils/validation";

type Tx = Prisma.TransactionClient;
type Bill = Awaited<ReturnType<typeof lockOpenBills>>[number];

// The bills to join are asked first: the waiter may prefer to keep them apart
class BillsError extends Error {
  constructor(public bills: { orderId: number; table: string; total: number }[]) {
    super("Estas mesas ya tienen cuenta. ¿Las juntamos en una sola o las dejamos separadas?");
  }
}
class JoinError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

// Every dish goes to one bill. The empty one is closed pointing to it, so the phone that asked keeps following it
async function mergeBills(tx: Tx, target: Bill, others: Bill[]) {
  const ids = others.map((bill) => bill.id);
  await tx.orderItem.updateMany({ where: { orderId: { in: ids } }, data: { orderId: target.id } });
  await tx.order.updateMany({ where: { id: { in: ids } }, data: { status: OrderStatus.CANCELLED, mergedIntoId: target.id, total: 0 } });
  // Phones of a bill that had already received others
  // (read first: updating by a column without index locks every order, and a new one could be refused)
  const earlier = await tx.order.findMany({ where: { mergedIntoId: { in: ids } }, select: { id: true } });
  if (earlier.length > 0) await tx.order.updateMany({ where: { id: { in: earlier.map((o) => o.id) } }, data: { mergedIntoId: target.id } });

  const all = [target, ...others];
  const cooking = await tx.orderItem.count({
    where: { orderId: target.id, status: { in: [OrderItemStatus.PENDING, OrderItemStatus.PREPARING] } },
  });
  const people = await tx.order.findMany({ where: { id: { in: all.map((b) => b.id) } }, select: { customerId: true, mozoId: true }, orderBy: { id: "asc" } });
  const notes = all.map((bill) => bill.comments).filter(Boolean).join(" / ");
  await tx.order.update({
    where: { id: target.id },
    data: {
      // Bills waiting for the register (charge first) keep waiting
      status: all.every((bill) => bill.status === OrderStatus.PENDING) ? OrderStatus.PENDING : cooking > 0 ? OrderStatus.PREPARING : OrderStatus.READY,
      total: roundMoney(all.reduce((sum, bill) => sum + bill.total, 0)),
      comments: notes ? notes.slice(0, ORDER_NOTE_MAX) : null,
      customerId: people.find((p) => p.customerId)?.customerId,
      mozoId: people.find((p) => p.mozoId)?.mozoId,
    },
  });
  return joinKitchenBills(tx, target.id, ids);
}

// Several tables for one group: one is the main one and the orders of all go there.
// Paying the bill frees the whole group. More tables can be added later by sending any table of the group
export async function joinTables(req: Request, res: Response, next: NextFunction) {
  try {
    const restaurantId = req.restaurantId;
    const ids: number[] = Array.isArray(req.body?.tableIds) ? [...new Set<number>(req.body.tableIds.map(Number))] : [];
    const choice = req.body?.bills === "merge" || req.body?.bills === "keep" ? req.body.bills : null;
    if (!restaurantId || ids.length < 2 || ids.length > 30 || !ids.every(Number.isInteger)) {
      return res.status(400).json({ success: false, message: "Elige al menos dos mesas." });
    }

    let ticketed = false;
    const { mainId, touched } = await prisma.$transaction(async (tx) => {
      // Two waiters joining at once, or an order coming in, take turns
      await tx.$queryRaw`SELECT id FROM \`Table\` WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
      const tables = await tx.table.findMany({
        where: { id: { in: ids }, diningArea: { restaurantId } },
        include: { joinedTables: { select: { id: true } } },
      });
      if (tables.length !== ids.length) throw new JoinError("No encontramos una de las mesas en tu local.", 404);

      const mains = new Set(tables.flatMap((t) => (t.joinedToId ? [t.joinedToId] : t.joinedTables.length ? [t.id] : [])));
      if (mains.size > 1) throw new JoinError("Elegiste mesas de dos grupos distintos. Separa uno primero.");
      const [groupMain] = mains;
      const newIds = ids.filter((id) => id !== groupMain && !tables.find((t) => t.id === id)?.joinedToId);
      if (groupMain && newIds.length === 0) throw new JoinError("Esas mesas ya están unidas.");

      // The table that already has people ordering is the main one
      const busy = await tx.order.findMany({
        where: { tableId: { in: ids }, type: OrderType.DINE_IN, status: { in: OPEN_TABLE_STATUSES } },
        select: { tableId: true },
      });
      const main = groupMain ?? ids.find((id) => busy.some((order) => order.tableId === id)) ?? ids[0];
      const joining = newIds.filter((id) => id !== main);

      // The joined tables first and the main one last, the same order in which an order takes them
      await tx.table.updateMany({ where: { id: { in: joining } }, data: { joinedToId: main, status: "OCCUPIED" } });
      await tx.table.update({ where: { id: main }, data: { status: "OCCUPIED" } });

      const bills = await lockOpenBills(tx, [main, ...joining], restaurantId);
      const numbers = new Map(tables.map((t) => [t.id, t.number]));
      if (bills.length > 1 && bills.some((bill) => joining.includes(bill.tableId)) && !choice) {
        const mainTable = await tx.table.findUniqueOrThrow({ where: { id: main }, select: { number: true } });
        throw new BillsError(bills.map((bill) => ({ orderId: bill.id, table: numbers.get(bill.tableId) ?? mainTable.number, total: bill.total })));
      }

      // Each dish remembers the table that asked for it
      for (const id of groupMain ? joining : [main, ...joining]) {
        await tx.orderItem.updateMany({
          where: { forTable: null, order: { tableId: id, type: OrderType.DINE_IN, status: { in: OPEN_TABLE_STATUSES } } },
          data: { forTable: numbers.get(id) },
        });
      }
      await tx.order.updateMany({
        where: { tableId: { in: joining }, type: OrderType.DINE_IN, status: { in: OPEN_TABLE_STATUSES } },
        data: { tableId: main },
      });

      // The kitchen reads the new tables of the bills it already has
      for (const bill of bills.filter((b) => joining.includes(b.tableId))) {
        if (await addMoveTicket(tx, bill.id, tableName({ number: numbers.get(bill.tableId) ?? "" }))) ticketed = true;
      }

      if (choice === "merge" && bills.length > 1) {
        const target = bills.find((bill) => bill.tableId === main) ?? bills[0];
        if (await mergeBills(tx, target, bills.filter((bill) => bill !== target))) ticketed = true;
      }
      return { mainId: main, touched: bills.map((bill) => bill.id) };
    });

    const group = await prisma.table.findUniqueOrThrow({ where: { id: mainId }, ...tableNumbers });
    const io = req.app.get("io");
    if (io) {
      if (ticketed) announceTickets(io, restaurantId);
      io.to(`restaurant-${restaurantId}`).emit("tables-updated", { mainTableId: mainId });
      for (const id of touched) io.to(`order-${id}`).emit("order-status-updated", { orderId: id });
    }
    return res.status(200).json({ success: true, mainTableId: mainId, message: `${tableName(group)}: unidas.` });
  } catch (error) {
    if (error instanceof BillsError) return res.status(409).json({ success: false, code: "BILLS", message: error.message, bills: error.bills });
    if (error instanceof JoinError) return res.status(error.status).json({ success: false, message: error.message });
    next(error);
  }
}

// A joined table leaves the group; from the main one, the whole group is undone.
// What was ordered stays on the bill of the main table
export async function separateTable(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    const restaurantId = req.restaurantId;
    if (isNaN(id) || !restaurantId) {
      return res.status(400).json({ success: false, message: "Mesa no válida." });
    }

    const result = await prisma.$transaction(async (tx) => {
      const table = await tx.table.findFirst({ where: { id, diningArea: { restaurantId } }, include: { joinedTables: { select: { id: true } } } });
      if (!table) return { status: 404, message: "Mesa no encontrada en este restaurante." };
      const leaving = table.joinedToId ? [table.id] : table.joinedTables.map((t) => t.id);
      if (leaving.length === 0) return { status: 400, message: "Esta mesa no está unida a otra." };

      await tx.table.updateMany({ where: { id: { in: leaving } }, data: { joinedToId: null } });
      for (const tableId of leaving) await releaseTable(tx, tableId);
      // Nobody ordered yet and no table is left joined: the main one is free too
      const main = table.joinedToId ?? table.id;
      if ((await tx.table.count({ where: { joinedToId: main } })) === 0) await releaseTable(tx, main);
      return { status: 200, message: table.joinedToId ? `Mesa ${table.number} separada.` : "Mesas separadas." };
    });

    if (result.status === 200) req.app.get("io")?.to(`restaurant-${restaurantId}`).emit("tables-updated", { tableId: id });
    return res.status(result.status).json({ success: result.status === 200, message: result.message });
  } catch (error) {
    next(error);
  }
}
