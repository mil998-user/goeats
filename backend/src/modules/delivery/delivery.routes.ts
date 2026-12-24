import { Router } from "express";
import { getUnassignedDeliveries } from "./dispatch";
import { authMiddleware } from "../../middlewares/auth";
import { announceAdmin } from "../../config/live";
import { authorize } from "../../middlewares/rbac";
import { Role } from "@prisma/client";
import { startTracking, track } from "./tracking.controller";
import {
  getAvailableOrders,
  takeOrder,
  completeDelivery,
  addObservation,
  getDriverActiveOrders,
  getDriverWalletHistory,
  getDriverDeliveryHistory,
  rechargeDriverWallet,
  getDriversList,
  toggleDriverActive,
  getDeliveryRates,
  saveDeliveryRate,
  getActiveRate,
  settleDriverBalance,
  updateDriverLocation,
  assignOrderToDriver,
  cancelDeliveryAsAdmin,
  getInProgressDeliveries,
  releaseDelivery,
} from "./delivery.controller";
import {
  startTrip,
  passOrder,
  cancelByDriver,
  reportNoShow,
  getIncidents,
  reviewIncident,
} from "./deliveryIncidents.controller";

const router = Router();

// The phone sends this one with its own key, not with the session
router.post("/track", track);

// Apply auth middleware to all delivery routes
router.use(authMiddleware);

// Driver endpoints (Role: MOTORIZADO)
router.get("/available", authorize([Role.MOTORIZADO]), getAvailableOrders);
router.post("/take/:id", authorize([Role.MOTORIZADO]), takeOrder);
router.post("/complete/:id", authorize([Role.MOTORIZADO]), completeDelivery);
router.post("/observation/:id", authorize([Role.MOTORIZADO]), addObservation);
router.post("/start/:id", authorize([Role.MOTORIZADO]), startTrip);
router.post("/pass/:id", authorize([Role.MOTORIZADO]), passOrder);
router.post("/cancel/:id", authorize([Role.MOTORIZADO]), cancelByDriver);
router.post("/no-show/:id", authorize([Role.MOTORIZADO]), reportNoShow);
router.post("/location", authorize([Role.MOTORIZADO]), updateDriverLocation);
router.post("/tracking", authorize([Role.MOTORIZADO]), startTracking);
router.get("/active", authorize([Role.MOTORIZADO]), getDriverActiveOrders);
router.get("/wallet", authorize([Role.MOTORIZADO]), getDriverWalletHistory);
router.get("/history", authorize([Role.MOTORIZADO]), getDriverDeliveryHistory);

// Super Admin endpoints (Role: SUPER_ADMIN)
router.get("/drivers", authorize([Role.SUPER_ADMIN]), getDriversList);
router.post("/drivers/:id/toggle-active", announceAdmin("accounts"), authorize([Role.SUPER_ADMIN]), toggleDriverActive);
router.post("/recharge", authorize([Role.SUPER_ADMIN]), rechargeDriverWallet);
router.post("/settle", authorize([Role.SUPER_ADMIN]), settleDriverBalance);
router.get("/rates", authorize([Role.SUPER_ADMIN]), getDeliveryRates);
router.post("/rates", announceAdmin("rates"), authorize([Role.SUPER_ADMIN]), saveDeliveryRate);
router.get("/incidents", authorize([Role.SUPER_ADMIN]), getIncidents);
router.get("/in-progress", authorize([Role.SUPER_ADMIN]), getInProgressDeliveries);
router.post("/orders/:id(\\d+)/assign", authorize([Role.SUPER_ADMIN]), assignOrderToDriver);
router.post("/orders/:id(\\d+)/release", authorize([Role.SUPER_ADMIN]), releaseDelivery);
router.post("/orders/:id(\\d+)/cancel", authorize([Role.SUPER_ADMIN]), cancelDeliveryAsAdmin);
router.get("/unassigned", authorize([Role.SUPER_ADMIN]), getUnassignedDeliveries);
router.post("/incidents/:id/review", authorize([Role.SUPER_ADMIN]), reviewIncident);

// General auth endpoint (e.g. CUSTOMER needs to calculate shipping cost)
router.get("/active-rate", getActiveRate);

export default router;
