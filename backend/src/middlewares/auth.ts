import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { prisma } from "../config/database";
import { Role } from "@prisma/client";
import { isTokenRevoked, passwordStamp } from "../config/session";
import { isDeviceAlive } from "../modules/devices/deviceRules";

// "Last used" is written at most this often
const SEEN_EVERY_MS = 5 * 60 * 1000;

export interface TokenPayload {
  userId: number;
  username: string;
  role: Role;
  restaurantId: number | null;
  deviceId?: number; // Empty only in sessions opened before devices existed
}

// Extend Express Request interface
declare global {
  namespace Express {
    interface Request {
      user?: TokenPayload;
      restaurantId?: number; // Injected for multi-tenant
    }
  }
}

// A valid signature isn't enough: the account must still exist and be active.
// Role and restaurant come from the database, so changes apply right away.
export async function getSessionUser(token: string): Promise<TokenPayload | null> {
  if (isTokenRevoked(token)) return null;
  let decoded: TokenPayload & { pv?: string; keyTime?: number };
  try {
    decoded = jwt.verify(token, env.JWT_SECRET) as TokenPayload & { pv?: string; keyTime?: number };
  } catch (error) {
    return null;
  }
  return readAccount(decoded);
}

type Signed = Pick<TokenPayload, "userId" | "deviceId"> & { pv?: string; keyTime?: number };
export async function readAccount(decoded: Signed): Promise<TokenPayload | null> {
  const user = await prisma.user.findUnique({
    where: { id: decoded.userId },
    select: {
      id: true,
      username: true,
      role: true,
      restaurantId: true,
      isActive: true,
      password: true,
      restaurant: { select: { isActive: true, status: true } },
      devices: { where: { id: decoded.deviceId ?? 0 } },
    },
  });
  if (!user || !user.isActive) return null;
  // The password changed after this session started
  if (decoded.pv !== passwordStamp(user.password)) return null;
  // A rejected, suspended or switched-off restaurant closes the sessions of all its people
  if (user.restaurant && (!user.restaurant.isActive || user.restaurant.status === "REJECTED" || user.restaurant.status === "SUSPENDED")) {
    return null;
  }

  if (decoded.deviceId) {
    // Closed from "Mis aparatos" or signed out
    const [device] = user.devices;
    if (!device || !isDeviceAlive(device)) return null;
    // The app is using the new key: the previous one is no longer needed
    if (!device.keyUsed && decoded.keyTime === device.rotatedAt?.getTime()) {
      await prisma.device.updateMany({ where: { id: device.id, rotatedAt: device.rotatedAt }, data: { keyUsed: true } });
    }
    if (Date.now() - device.lastSeenAt.getTime() > SEEN_EVERY_MS) {
      await prisma.device.updateMany({ where: { id: device.id }, data: { lastSeenAt: new Date() } });
    }
  }

  return { userId: user.id, username: user.username, role: user.role, restaurantId: user.restaurantId, deviceId: decoded.deviceId };
}

export async function authMiddleware(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ success: false, message: "No token provided, authorization denied" });
  }

  const token = authHeader.split(" ")[1];

  try {
    const user = await getSessionUser(token);
    if (!user) {
      return res.status(401).json({ success: false, message: "Token is invalid or expired" });
    }
    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}
