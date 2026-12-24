import { Device, Prisma, PushMessage } from "@prisma/client";
import { prisma } from "../../config/database";
import { passwordStamp } from "../../config/session";
import { isDeviceAlive } from "../devices/deviceRules";
import { fitsApp, nextAttempt } from "./pushRules";
import { pushReady, sendPush } from "./pushSender";

const CHECK_EVERY_MS = 2000;
const AT_ONCE = 20;
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

export interface PushNotice {
  kind: string;
  key: string; // The same key never reaches the same device twice
  title: string;
  body: string;
  url: string;
  ttlMs: number;
  afterMs?: number;
}

type Db = Prisma.TransactionClient;
const canReceive = (device: Device & { user: { isActive: boolean; password: string } }) =>
  !!device.pushToken && device.user.isActive && isDeviceAlive(device) && device.passwordStamp === passwordStamp(device.user.password);

// First it is saved, then it is sent: a restart loses nothing
export async function enqueuePush(userIds: number[], notice: PushNotice, db: Db = prisma, onlyDevice?: number) {
  if (userIds.length === 0 || !pushReady()) return;
  const devices = await db.device.findMany({
    where: { userId: { in: userIds }, id: onlyDevice, pushToken: { not: null }, revokedAt: null },
    include: { user: { select: { isActive: true, password: true } } },
  });
  const sendAt = new Date(Date.now() + (notice.afterMs ?? 0));
  const data = devices.filter((device) => canReceive(device) && fitsApp(notice.url, device.app)).map((device) => ({
    deviceId: device.id,
    kind: notice.kind,
    title: notice.title.slice(0, 80),
    body: notice.body.slice(0, 200),
    url: notice.url,
    dedupeKey: `${notice.key}:${device.id}`,
    sendAt,
    expiresAt: new Date(sendAt.getTime() + notice.ttlMs),
  }));
  if (data.length > 0) await db.pushMessage.createMany({ data, skipDuplicates: true });
}

let stillNeeded: (message: PushMessage) => Promise<boolean> = async () => true;
const sending = new Set<number>();

async function deliver(message: PushMessage) {
  const now = new Date();
  // Taken with the time of the next try already written: if the server dies here, it is tried again then
  const attempts = message.attempts + 1;
  const retryAt = nextAttempt(attempts, now);
  const claimed = await prisma.pushMessage.updateMany({
    where: { id: message.id, status: "PENDING", attempts: message.attempts },
    data: { attempts, sendAt: retryAt ?? new Date(now.getTime() + 60000) },
  });
  if (claimed.count === 0) return;
  const close = (status: string, lastError: string | null = null) =>
    prisma.pushMessage.updateMany({ where: { id: message.id, status: "PENDING" }, data: { status, lastError: lastError?.slice(0, 200), sentAt: status === "SENT" ? new Date() : undefined } });

  if (message.expiresAt <= now) return close("EXPIRED", message.lastError);
  if (attempts > 5) return close("FAILED", message.lastError ?? "Sin respuesta");
  const device = await prisma.device.findUnique({ where: { id: message.deviceId }, include: { user: { select: { isActive: true, password: true } } } });
  if (!device || !canReceive(device) || !(await stillNeeded(message))) return close("CANCELLED");

  const { result, error } = await sendPush(message, device);
  if (result === "sent") return close("SENT");
  if (result === "dead-token") {
    await prisma.device.updateMany({ where: { id: device.id, pushToken: device.pushToken }, data: { pushToken: null } });
    return close("FAILED", "El aparato ya no recibe avisos");
  }
  if (result === "failed" || !retryAt) return close("FAILED", error);
  await prisma.pushMessage.updateMany({ where: { id: message.id }, data: { lastError: error?.slice(0, 200) } });
}

// Each notice goes on its own: a slow one does not hold the rest
export async function sendDue() {
  const room = AT_ONCE - sending.size;
  if (room <= 0) return;
  const due = await prisma.pushMessage.findMany({
    where: { status: "PENDING", sendAt: { lte: new Date() }, id: { notIn: [...sending] } },
    orderBy: { sendAt: "asc" },
    take: room,
  });
  for (const message of due) {
    if (sending.has(message.id)) continue;
    sending.add(message.id);
    deliver(message)
      .catch((error) => console.error(`[Push] Could not send notice ${message.id}:`, error))
      .finally(() => sending.delete(message.id));
  }
}

async function cleanUp() {
  const old = new Date(Date.now() - KEEP_MS);
  await prisma.pushMessage.deleteMany({ where: { createdAt: { lt: old } } });
  await prisma.orderPushState.deleteMany({ where: { updatedAt: { lt: old } } });
}
async function cleanUpDevices() {
  const month = new Date(Date.now() - KEEP_MS);
  await prisma.device.deleteMany({ where: { OR: [{ app: "web", createdAt: { lt: month } }, { revokedAt: { lt: month } }, { lastSeenAt: { lt: new Date(Date.now() - 4 * KEEP_MS) } }] } });
}

export function startPushQueue(needed: typeof stillNeeded) {
  const clean = () => Promise.all([cleanUp(), cleanUpDevices()]).catch((error) => console.error("[Push] Could not clean up:", error));
  setInterval(clean, 6 * 60 * 60 * 1000).unref();
  if (!pushReady()) {
    console.log("[Push] Notices to phones are off: FIREBASE_SERVICE_ACCOUNT is empty.");
    return;
  }
  stillNeeded = needed;
  setInterval(() => sendDue().catch((error) => console.error("[Push] Could not read the queue:", error)), CHECK_EVERY_MS).unref();
}
