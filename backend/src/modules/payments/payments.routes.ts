import { Role } from "@prisma/client";
import { Router } from "express";
import { authMiddleware } from "../../middlewares/auth";
import { authorize } from "../../middlewares/rbac";
import { limitRequests } from "../../utils/rateLimit";
import { getPayment, getPaymentOptions, returnFromPayphone, startPayment } from "./payments.controller";

const router = Router();
const MINUTE_MS = 60 * 1000;
const byUser = (req: { user?: { userId: number }; ip?: string }) => `${req.user?.userId ?? req.ip}`;

router.get("/options", getPaymentOptions);
router.post("/payphone/return", limitRequests(60, 5 * MINUTE_MS, "Demasiados intentos. Espera unos minutos."), returnFromPayphone);
router.post("/", authMiddleware, authorize([Role.CUSTOMER]), limitRequests(20, 10 * MINUTE_MS, "Demasiados intentos de pago. Espera unos minutos.", byUser), startPayment);
router.get("/:id", authMiddleware, authorize([Role.CUSTOMER, Role.RESTAURANT_OWNER]), getPayment);

export default router;
