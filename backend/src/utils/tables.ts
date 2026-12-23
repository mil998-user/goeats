import { OrderStatus, OrderType, Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;

// Orders still being attended at a table
export const OPEN_TABLE_STATUSES: OrderStatus[] = [OrderStatus.PENDING, OrderStatus.PREPARING, OrderStatus.READY];

// Frees a table only when no other order is still open there.
// The tables joined to it are released with it, so the next group finds them free.
export async function releaseTable(tx: Tx, tableId: number, exceptOrderId?: number) {
  const stillOpen = await tx.order.count({
    where: {
      tableId,
      type: OrderType.DINE_IN,
      status: { in: OPEN_TABLE_STATUSES },
      ...(exceptOrderId ? { id: { not: exceptOrderId } } : {}),
    },
  });
  if (stillOpen > 0) return false;

  await tx.table.update({ where: { id: tableId }, data: { status: "FREE" } });
  await tx.table.updateMany({ where: { joinedToId: tableId }, data: { joinedToId: null, status: "FREE" } });
  return true;
}

// A joined table sends its orders to the main table of the group
export async function resolveOrderTable(tx: Tx, tableId: number, restaurantId: number) {
  const table = await tx.table.findFirst({
    where: { id: tableId, diningArea: { restaurantId } },
    select: { id: true },
  });
  if (!table) return null;
  // Read with a lock: someone may be joining this table to a group right now
  const [row] = await tx.$queryRaw<{ joinedToId: number | null }[]>`SELECT joinedToId FROM \`Table\` WHERE id = ${tableId} FOR UPDATE`;
  return row?.joinedToId ? Number(row.joinedToId) : table.id;
}

// Why these tables can't be deleted yet, or null when they can.
// An occupied table, one joined to another, or one with open orders keeps its orders tied to it.
export async function getTableDeleteBlock(db: Pick<Tx, "order" | "table">, tableIds: number[]) {
  if (tableIds.length === 0) return null;
  const openOrders = await db.order.count({
    where: { tableId: { in: tableIds }, type: OrderType.DINE_IN, status: { in: OPEN_TABLE_STATUSES } },
  });
  if (openOrders > 0) return "Hay pedidos abiertos en esta mesa. Cóbralos o cancélalos antes de borrarla.";
  const busy = await db.table.count({
    where: {
      OR: [
        { id: { in: tableIds }, status: "OCCUPIED" },
        { id: { in: tableIds }, joinedToId: { not: null } },
        { joinedToId: { in: tableIds } },
      ],
    },
  });
  if (busy > 0) return "La mesa está ocupada o unida a otra. Libérala o sepárala antes de borrarla.";
  return null;
}

// Tables joined to a main one, for the screens that name the group ("Mesas 4 + 5 + 6")
const joinedNumbers = { select: { id: true, number: true }, orderBy: { id: "asc" } } satisfies Prisma.Table$joinedTablesArgs;
export const tableWithGroup = { include: { joinedTables: joinedNumbers } } satisfies Prisma.TableDefaultArgs;
export const tableNumbers = { select: { number: true, joinedTables: joinedNumbers } } satisfies Prisma.TableDefaultArgs;

// Same rule as the frontend (frontend/src/utils/tableName.ts)
export function tableName(table: { number: string; joinedTables?: { number: string }[] }) {
  const numbers = [table, ...(table.joinedTables ?? [])].map((t) => t.number).sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
  return numbers.length > 1 ? `Mesas ${numbers.join(" + ")}` : `Mesa ${numbers[0]}`;
}

// "la Mesa 4", "las Mesas 4 + 5"
export const withArticle = (name: string) => `${name.startsWith("Mesas") ? "las" : "la"} ${name}`;

// Numbers of the tables of a group, or none when the table is on its own
export async function getGroupNumbers(tx: Tx, mainTableId: number | null) {
  if (!mainTableId) return [];
  const group = await tx.table.findMany({ where: { OR: [{ id: mainTableId }, { joinedToId: mainTableId }] }, select: { number: true } });
  return group.length > 1 ? group.map((t) => t.number) : [];
}

// Table a dish is for. Anything that is not in the group is for everyone
export function readForTable(value: unknown, allowed: (string | null)[]) {
  return typeof value === "string" && allowed.includes(value) ? value : null;
}

// Bills of these tables still open and not charged. Locked, so nobody charges or changes them meanwhile
export async function lockOpenBills(tx: Tx, tableIds: number[], restaurantId: number) {
  const rows = await tx.$queryRaw<{ id: number; tableId: number; status: OrderStatus; total: number; comments: string | null }[]>`
    SELECT o.id, o.tableId, o.status, o.total, o.comments FROM \`Order\` o
    WHERE o.tableId IN (${Prisma.join(tableIds)}) AND o.restaurantId = ${restaurantId} AND o.type = 'DINE_IN'
      AND o.status IN (${Prisma.join(OPEN_TABLE_STATUSES)})
      AND (o.paymentStatus IS NULL OR o.paymentStatus <> 'APPROVED')
      AND NOT EXISTS (SELECT 1 FROM Sale s WHERE s.orderId = o.id)
    ORDER BY o.id ASC FOR UPDATE`;
  return rows.map((row) => ({ ...row, id: Number(row.id), tableId: Number(row.tableId), total: Number(row.total) }));
}
