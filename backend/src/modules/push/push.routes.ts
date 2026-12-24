import { Role } from "@prisma/client";
import { NextFunction, Request, Response, Router } from "express";
import { prisma } from "../../config/database";
import { authMiddleware } from "../../middlewares/auth";
import { authorize } from "../../middlewares/rbac";
import { isDeviceAlive } from "../devices/deviceRules";
import { pushReady } from "./pushSender";

const router = Router();
router.use(authMiddleware);
const DAYS = 7;

router.get("/stats", authorize([Role.SUPER_ADMIN]), async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const createdAt = { gte: new Date(Date.now() - DAYS * 24 * 60 * 60 * 1000) };
    const [groups, opened, devices, errors] = await Promise.all([
      prisma.pushMessage.groupBy({ by: ["status"], where: { createdAt }, _count: { _all: true } }),
      prisma.pushMessage.count({ where: { createdAt, openedAt: { not: null } } }),
      prisma.device.findMany({ where: { pushToken: { not: null }, revokedAt: null }, select: { app: true, platform: true, createdAt: true, lastSeenAt: true, revokedAt: true } }),
      prisma.pushMessage.groupBy({ by: ["lastError"], where: { createdAt, status: "FAILED", lastError: { not: null } }, _count: { _all: true } }),
    ]);
    const count = (status: string) => groups.find((group) => group.status === status)?._count._all ?? 0;
    const active = devices.filter((device) => isDeviceAlive(device));
    return res.json({
      success: true,
      ready: pushReady(),
      days: DAYS,
      sent: count("SENT"), failed: count("FAILED"), expired: count("EXPIRED"), waiting: count("PENDING"), opened,
      devices: { web: active.filter((d) => d.platform === "web").length, android: active.filter((d) => d.platform === "android").length, ios: active.filter((d) => d.platform === "ios").length },
      errors: errors.map((error) => ({ text: error.lastError, count: error._count._all })).sort((a, b) => b.count - a.count).slice(0, 5),
    });
  } catch (error) {
    next(error);
  }
});

router.post("/:id/opened", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = Number(req.params.id);
    const mine = Number.isInteger(id)
      ? await prisma.pushMessage.updateMany({ where: { id, openedAt: null, device: { userId: req.user!.userId } }, data: { openedAt: new Date() } })
      : { count: 0 };
    return mine.count > 0 ? res.json({ success: true }) : res.status(404).json({ success: false, message: "Ese aviso no es tuyo o ya se abrió." });
  } catch (error) {
    next(error);
  }
});

export default router;
