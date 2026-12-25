import { Role } from "@prisma/client";
import { NextFunction, Request, Response, Router } from "express";
import { announceAdmin } from "../../config/live";
import { authMiddleware } from "../../middlewares/auth";
import { tenantMiddleware } from "../../middlewares/tenant";
import { authorize } from "../../middlewares/rbac";
import { getAllPromoStatus, getPromoStatus, MAX_MIN_PROMOS, setMinPromoDishes } from "./promotions.service";

const router = Router();
router.use(authMiddleware);

const answer = (read: (req: Request) => Promise<object>) => async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.status(200).json({ success: true, ...(await read(req)) });
  } catch (error) {
    next(error);
  }
};

router.get("/mine", authorize([Role.RESTAURANT_OWNER]), tenantMiddleware, answer((req) => getPromoStatus(req.restaurantId as number)));
router.get("/", authorize([Role.SUPER_ADMIN]), answer(() => getAllPromoStatus()));
router.put("/settings", announceAdmin("promotions"), authorize([Role.SUPER_ADMIN]), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const min = Number(req.body?.minPromoDishes);
    if (!Number.isInteger(min) || min < 1 || min > MAX_MIN_PROMOS) {
      return res.status(400).json({ success: false, message: `Escribe un número entero, de 1 a ${MAX_MIN_PROMOS}.` });
    }
    await setMinPromoDishes(min);
    return res.status(200).json({ success: true, min });
  } catch (error) {
    next(error);
  }
});

export default router;
