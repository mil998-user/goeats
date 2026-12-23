import { OrderStatus, Prisma } from "@prisma/client";
import { prisma } from "../config/database";

// Ecuador is always five hours behind UTC (no daylight saving)
const ECUADOR_OFFSET_MS = 5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function startOfEcuadorDay(now = new Date()) {
  const local = now.getTime() - ECUADOR_OFFSET_MS;
  return new Date(Math.floor(local / DAY_MS) * DAY_MS + ECUADOR_OFFSET_MS);
}

// Empty means no limit. Returns undefined when what was written is not a whole number from 1 to 9999
export function readStockLimit(value: unknown): number | null | undefined {
  if (value === undefined || value === null || value === "" || Number(value) === 0) return null;
  const limit = Number(value);
  return Number.isInteger(limit) && limit >= 1 && limit <= 9999 ? limit : undefined;
}

type Db = Prisma.TransactionClient | typeof prisma;
type LimitedVariant = { id: number; stockLimit: number | null };

// How many of each limited dish can still be sold today. Cancelled orders give theirs back
export async function getLeftToday(db: Db, variants: LimitedVariant[]) {
  const limited = variants.filter((variant) => variant.stockLimit !== null);
  const left = new Map<number, number>();
  if (limited.length === 0) return left;
  const sold = await db.orderItem.groupBy({
    by: ["variantId"],
    where: {
      variantId: { in: limited.map((variant) => variant.id) },
      order: { createdAt: { gte: startOfEcuadorDay() }, status: { not: OrderStatus.CANCELLED } },
    },
    _sum: { quantity: true },
  });
  const soldById = new Map(sold.map((row) => [row.variantId, row._sum.quantity ?? 0]));
  for (const { id, stockLimit } of limited) {
    // A dish shared between separate bills is stored in parts (0.333): they add up to a whole one
    left.set(id, Math.max(0, (stockLimit as number) - Math.round(soldById.get(id) ?? 0)));
  }
  return left;
}

type Line = { variantId: unknown; quantity: unknown };

const addUp = (lines: Line[]) => {
  const totals = new Map<number, number>();
  for (const line of lines) {
    const id = Number(line.variantId);
    const quantity = Number(line.quantity);
    if (Number.isInteger(id) && Number.isFinite(quantity)) totals.set(id, (totals.get(id) ?? 0) + quantity);
  }
  return totals;
};

// Must be the first step of the transaction: the lock makes two orders for the last dish wait their turn,
// and what the other one sold is already visible after it. `previous` is what the order already had
export async function checkDailyLimits(tx: Prisma.TransactionClient, lines: Line[], previous: Line[] = []) {
  const before = addUp(previous);
  const wanted = new Map([...addUp(lines)].map(([id, quantity]) => [id, quantity - (before.get(id) ?? 0)] as const).filter(([, extra]) => extra > 0));
  if (wanted.size === 0) return;

  // Read outside the transaction, so dishes without a limit are never locked
  const limited = await prisma.menuItemVariant.findMany({
    where: { id: { in: [...wanted.keys()] }, stockLimit: { not: null } },
    select: { id: true, stockLimit: true, name: true, menuItem: { select: { name: true } } },
    orderBy: { id: "asc" },
  });
  if (limited.length === 0) return;
  await tx.$queryRaw`SELECT id FROM \`MenuItemVariant\` WHERE id IN (${Prisma.join(limited.map((variant) => variant.id))}) ORDER BY id FOR UPDATE`;

  const left = await getLeftToday(tx, limited);
  for (const variant of limited) {
    const available = left.get(variant.id) ?? 0;
    if ((wanted.get(variant.id) ?? 0) <= available) continue;
    const dish = variant.name === "Unidad" ? variant.menuItem.name : `${variant.menuItem.name} (${variant.name})`;
    throw new Error(available === 0 ? `${dish} se agotó por hoy.` : `De ${dish} ${available === 1 ? "solo queda 1" : `solo quedan ${available}`} por hoy.`);
  }
}
