import { NextFunction, Request, Response } from "express";
import { OrderStatus, Role } from "@prisma/client";
import { prisma } from "../../config/database";
import { readTrackingKey, signTrackingKey } from "../../config/session";
import { readAccount } from "../../middlewares/auth";

// An old point would show the driver where they no longer are
const MAX_AGE_SECONDS = 30;
const onTheWay = (driverId: number) => ({ deliveryDriverId: driverId, status: OrderStatus.DELIVERING });

export async function startTracking(req: Request, res: Response, next: NextFunction) {
  try {
    const { userId, deviceId } = req.user!;
    if ((await prisma.order.count({ where: onTheWay(userId) })) === 0) {
      return res.status(409).json({ success: false, message: "Tu ubicación se comparte solo con un pedido en curso." });
    }
    const { password } = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { password: true } });
    return res.json({ success: true, key: signTrackingKey(userId, deviceId, password) });
  } catch (error) {
    next(error);
  }
}

// Every 10 seconds from the phone. active: false turns the location off there. Without a point it only asks
export async function track(req: Request, res: Response, next: NextFunction) {
  try {
    const signed = readTrackingKey((req.headers.authorization ?? "").replace(/^Bearer /, ""));
    // keyTime 0: this is not the session, so it says nothing about the renewal of its key
    const driver = signed && (await readAccount({ ...signed, keyTime: 0 }));
    if (!driver || driver.role !== Role.MOTORIZADO) return res.status(401).json({ success: false, active: false });

    const orders = await prisma.order.findMany({ where: onTheWay(driver.userId), select: { id: true } });
    if (orders.length === 0) return res.json({ success: true, active: false });

    const { latitude, longitude, ageSeconds } = req.body ?? {};
    if (latitude === undefined && longitude === undefined) return res.json({ success: true, active: true });
    const [lat, lng, age] = [latitude, longitude, ageSeconds].map((value) => (typeof value === "number" ? value : NaN));
    if (!(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180) || !(age >= 0)) return res.status(400).json({ success: false, active: true });
    if (age > MAX_AGE_SECONDS) return res.json({ success: true, active: true });

    const at = new Date(Date.now() - age * 1000);
    await prisma.$transaction([
      prisma.user.update({ where: { id: driver.userId }, data: { lastLat: lat, lastLng: lng, lastLocationAt: at }, select: { id: true } }),
      // The status again: an order delivered in between stays as it was
      prisma.order.updateMany({ where: { id: { in: orders.map((order) => order.id) }, ...onTheWay(driver.userId) }, data: { driverLat: lat, driverLng: lng } }),
    ]);
    const io = req.app.get("io");
    for (const { id } of orders) {
      const payload = { orderId: id, driverId: driver.userId, driverLat: lat, driverLng: lng, timestamp: at.toISOString() };
      io?.to(`order-${id}`).emit(`order-${id}-location`, payload);
      io?.to(`order-${id}`).emit("driver-location-updated", payload);
    }
    return res.json({ success: true, active: true });
  } catch (error) {
    next(error);
  }
}
