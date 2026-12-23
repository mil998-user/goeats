import crypto from "crypto";
import { prisma } from "../config/database";

const newKey = () => crypto.randomBytes(12).toString("base64url");

// Keys of the tables of a restaurant. A table without one gets it here; the printed ones never change on their own
export async function getTableQrKeys(restaurantId: number): Promise<Record<number, string>> {
  const where = { diningArea: { restaurantId } };
  const missing = await prisma.table.findMany({ where: { ...where, qrKey: null }, select: { id: true } });
  if (missing.length > 0) {
    await prisma.tableQrKey.createMany({ data: missing.map(({ id }) => ({ tableId: id, key: newKey() })), skipDuplicates: true });
  }
  const keys = await prisma.tableQrKey.findMany({ where: { table: where } });
  return Object.fromEntries(keys.map(({ tableId, key }) => [tableId, key]));
}

// The code printed before stops working
export async function renewTableQrKey(tableId: number) {
  const key = newKey();
  await prisma.tableQrKey.upsert({ where: { tableId }, create: { tableId, key }, update: { key } });
  return key;
}

export async function isTableQrKey(tableId: number, given: unknown) {
  if (typeof given !== "string" || !given || !Number.isInteger(tableId)) return false;
  const saved = await prisma.tableQrKey.findUnique({ where: { tableId } });
  return saved?.key === given;
}
