import { Role } from "@prisma/client";
import { NextFunction, Request, Response, Router } from "express";
import { announceAdmin } from "../../config/live";
import { prisma } from "../../config/database";
import { notifySaasOrder } from "../../config/realtime";
import { authMiddleware } from "../../middlewares/auth";
import { authorize, ownerOnly } from "../../middlewares/rbac";
import { limitRequests } from "../../utils/rateLimit";
import { getReceiptError } from "../../utils/validation";
import { openCardPayment } from "../payments/payments.controller";
import { cancelMySaaSOrder } from "../saas/saas.controller";
import { FreeMode, isPlanKey, settingsError } from "./planRules";
import { getAllPlans, getMyPlan, getPlanSettings, giftDays, planNameOf, RESTAURANT_PLAN, savePlanSettings, syncPlanBranches } from "./restaurantPlan.service";

const router = Router();
router.use(authMiddleware);

const OWNER = ownerOnly;
const ADMIN = authorize([Role.SUPER_ADMIN]);
const MAX_GIFT_DAYS = 365;
const run = (handler: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => handler(req, res).catch(next);
const limitPayments = limitRequests(20, 10 * 60 * 1000, "Demasiados intentos de pago. Espera unos minutos.", (req) => `${req.user?.userId ?? req.ip}`);

// Any person of the restaurant: whether it is suspended, to say it instead of showing errors
router.get("/status", (req, res) => res.json({ success: true, paused: !!req.user?.planPaused }));

router.get("/mine", OWNER, run(async (req, res) => {
  const restaurantId = req.user!.restaurantId as number;
  await syncPlanBranches(req.app.get("io"), restaurantId);
  return res.json({ success: true, ...(await getMyPlan(restaurantId)) });
}));

// The plan and its price of today. It answers the request itself when they cannot be bought
async function readPurchase(req: Request, res: Response) {
  const { plan, amount } = req.body ?? {};
  const restaurantId = req.user!.restaurantId as number;
  if (!isPlanKey(plan)) {
    res.status(400).json({ success: false, message: "Elige el plan mensual o el anual." });
    return null;
  }
  await syncPlanBranches(req.app.get("io"), restaurantId);
  const mine = await getMyPlan(restaurantId);
  if (mine.status === "FREE" && !mine.endsAt) {
    res.status(409).json({ success: false, message: "Ahora GoEats es gratis para tu local. No tienes que pagar nada." });
    return null;
  }
  const offer = plan === "ANNUAL" ? mine.offer.annual : mine.offer.monthly;
  if (Math.abs(Number(amount) - offer.amount) > 0.001) {
    res.status(409).json({ success: false, code: "PRICE_CHANGED", message: `El precio de este plan ahora es $${offer.amount.toFixed(2)}. Revísalo y paga otra vez.` });
    return null;
  }
  return { type: RESTAURANT_PLAN as typeof RESTAURANT_PLAN, planName: planNameOf(plan), amount: offer.amount, restaurantId, branches: mine.branches };
}

router.post("/pay", OWNER, limitPayments, run(async (req, res) => {
  const purchase = await readPurchase(req, res);
  if (purchase) await openCardPayment(req, res, { ...purchase, reference: `GoEats: ${purchase.planName}` });
}));

router.post("/transfer", OWNER, limitPayments, run(async (req, res) => {
  const receiptError = getReceiptError(req.body?.paymentReceipt);
  if (receiptError) return res.status(400).json({ success: false, message: receiptError });
  const purchase = await readPurchase(req, res);
  if (!purchase) return;
  const sent = await prisma.$transaction(async (tx) => {
    // One request at a time, also with two taps
    await tx.$queryRaw`SELECT id FROM Restaurant WHERE id = ${purchase.restaurantId} FOR UPDATE`;
    if (await tx.saaSOrder.count({ where: { restaurantId: purchase.restaurantId, type: RESTAURANT_PLAN, status: "PENDING" } })) return false;
    await tx.saaSOrder.create({ data: { ...purchase, userId: req.user!.userId, paymentMethod: "TRANSFER", paymentReceipt: req.body.paymentReceipt, status: "PENDING" } });
    return true;
  });
  if (!sent) return res.status(409).json({ success: false, message: "Ya tienes un pago en revisión. Espera la respuesta o cancélalo para enviar otro." });
  notifySaasOrder(req.app.get("io"), req.user!.userId);
  return res.status(201).json({ success: true });
}));

router.post("/payments/:id/cancel", OWNER, cancelMySaaSOrder);

router.get("/", ADMIN, run(async (_req, res) => res.json({ success: true, ...(await getAllPlans()) })));

router.put("/settings", announceAdmin("plans", "accounts"), ADMIN, run(async (req, res) => {
  const body = req.body ?? {};
  const now = await getPlanSettings();
  const error = settingsError(body, new Date(), { mode: now.restaurantFreeMode as FreeMode, until: now.restaurantFreeUntil });
  if (error) return res.status(400).json({ success: false, message: error });
  await savePlanSettings(req.app.get("io"), body);
  return res.json({ success: true });
}));

router.post("/restaurants/:id/gift", announceAdmin("accounts"), ADMIN, run(async (req, res) => {
  const restaurantId = Number(req.params.id);
  const days = req.body?.days;
  if (!Number.isInteger(days) || days < 1 || days > MAX_GIFT_DAYS) return res.status(400).json({ success: false, message: `Escribe un número entero de días, de 1 a ${MAX_GIFT_DAYS}.` });
  const restaurant = Number.isInteger(restaurantId) ? await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { planStartedAt: true, planFreeUntil: true } }) : null;
  if (!restaurant) return res.status(404).json({ success: false, message: "No encontramos ese restaurante." });
  if (!restaurant.planStartedAt || !restaurant.planFreeUntil) return res.status(409).json({ success: false, message: "Este local ya es gratis y no tiene fecha de fin." });
  await giftDays(req.app.get("io"), req.user!.userId, restaurantId, days);
  return res.json({ success: true });
}));

export default router;
