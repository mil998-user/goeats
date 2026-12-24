import { Device, Prisma, Role } from "@prisma/client";
import { Request } from "express";
import type { Server } from "socket.io";
import { prisma } from "../../config/database";
import { env } from "../../config/env";
import { deviceRoom } from "../../config/realtime";
import { passwordStamp, signSessionToken } from "../../config/session";
import { deviceLabel, hashKey, isDeviceAlive, newKey, nextKey, readRefresh } from "./deviceRules";

const APPS = ["goeats", "socios"];
const PLATFORMS = ["android", "ios"];

interface Account {
  id: number;
  username: string;
  role: Role;
  restaurantId: number | null;
  password: string;
}

const tokenFor = (user: Account, device: Pick<Device, "id" | "rotatedAt">) =>
  signSessionToken(
    { userId: user.id, username: user.username, role: user.role, restaurantId: user.restaurantId, deviceId: device.id, keyTime: device.rotatedAt?.getTime() },
    user.password
  );

// Every sign-in is a device. Only the apps say which one they are, and only they get a key to stay signed in
export async function openSession(req: Request, user: Account): Promise<{ token: string; refreshToken?: string }> {
  const asked = req.body?.device;
  const isApp = APPS.includes(asked?.app) && PLATFORMS.includes(asked?.platform);
  const key = isApp ? newKey() : null;
  const label = isApp && typeof asked.label === "string" && asked.label.trim() ? asked.label.trim() : deviceLabel(req.headers["user-agent"]);
  const device = await prisma.device.create({
    data: {
      userId: user.id,
      app: isApp ? asked.app : "web",
      platform: isApp ? asked.platform : "web",
      label: label.slice(0, 80),
      refreshHash: key && hashKey(key),
      passwordStamp: passwordStamp(user.password),
    },
  });
  return { token: tokenFor(user, device), ...(key ? { refreshToken: `${device.id}.${key}` } : {}) };
}

export async function closeDevices(io: Server | null | undefined, where: { userId: number; id?: number | { not: number } }) {
  const open = await prisma.device.findMany({ where: { ...where, revokedAt: null }, select: { id: true } });
  if (open.length === 0) return 0;
  const { count } = await prisma.device.updateMany({
    where: { id: { in: open.map((device) => device.id) } },
    data: { revokedAt: new Date(), refreshHash: null, previousHash: null, pushToken: null },
  });
  for (const { id } of open) io?.in(deviceRoom(id)).disconnectSockets(true);
  return count;
}

// The password changed from this device: it stays in, the others go out
export async function keepOnlyThisDevice(req: Request, user: Account) {
  const deviceId = req.user?.deviceId;
  await closeDevices(req.app.get("io"), { userId: user.id, ...(deviceId ? { id: { not: deviceId } } : {}) });
  if (!deviceId) return (await openSession(req, user)).token;
  const device = await prisma.device.update({ where: { id: deviceId }, data: { passwordStamp: passwordStamp(user.password) } });
  return tokenFor(user, device);
}

const isOpenAccount = (user: { isActive: boolean; restaurant: { isActive: boolean; status: string } | null }) =>
  user.isActive && (!user.restaurant || (user.restaurant.isActive && !["REJECTED", "SUSPENDED"].includes(user.restaurant.status)));

export async function refreshSession(io: Server | null | undefined, refreshToken: unknown) {
  const [, rawId, key] = (typeof refreshToken === "string" && refreshToken.length < 200 && /^(\d{1,9})\.([\w-]+)$/.exec(refreshToken)) || [];
  if (!rawId) return null;
  const id = Number(rawId);
  // Twice at most: if another request renewed in between, this one gets the same new key
  for (let round = 0; round < 2; round++) {
    const device = await prisma.device.findUnique({ where: { id }, include: { user: { include: { restaurant: { select: { isActive: true, status: true } } } } } });
    if (!device || device.passwordStamp !== passwordStamp(device.user.password) || !isOpenAccount(device.user)) return null;
    const answer = readRefresh(device, key);
    if (answer === "refuse") return null;
    if (answer === "close") {
      await closeDevices(io, { userId: device.userId, id });
      return null;
    }
    const next = nextKey(env.JWT_SECRET, id, key);
    const now = new Date();
    if (answer === "repeat") return { token: tokenFor(device.user, device), refreshToken: `${id}.${next}` };
    const { count } = await prisma.device.updateMany({
      where: { id, refreshHash: device.refreshHash, revokedAt: null },
      data: { refreshHash: hashKey(next), previousHash: device.refreshHash, rotatedAt: now, keyUsed: false, lastSeenAt: now },
    });
    if (count > 0) return { token: tokenFor(device.user, { id, rotatedAt: now }), refreshToken: `${id}.${next}` };
  }
  return null;
}

export async function listDevices(userId: number, currentId?: number) {
  const devices = await prisma.device.findMany({ where: { userId, revokedAt: null }, orderBy: { lastSeenAt: "desc" }, take: 100 });
  return devices
    .filter((device) => isDeviceAlive(device))
    .map((device) => ({
      id: device.id,
      app: device.app,
      label: device.label,
      lastSeenAt: device.lastSeenAt,
      pushOn: !!device.pushToken,
      current: device.id === currentId,
    }));
}

// The address belongs to the phone, not to the person: whoever turns the notices on now is the only one who gets them there
export async function setPushToken(deviceId: number, pushToken: string | null) {
  const data = { pushToken, pushTokenAt: pushToken ? new Date() : null };
  // Without a transaction: clearing an address nobody has locks the others that turn theirs on at the same time
  for (let round = 0; ; round++) {
    const owner = pushToken ? await prisma.device.findUnique({ where: { pushToken }, select: { id: true } }) : null;
    if (owner && owner.id !== deviceId) await prisma.device.updateMany({ where: { id: owner.id, pushToken }, data: { pushToken: null } });
    try {
      await prisma.device.updateMany({ where: { id: deviceId, revokedAt: null }, data });
      return;
    } catch (error) {
      const taken = error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
      if (!taken || round === 2) throw error;
    }
  }
}
