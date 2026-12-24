import { Router } from "express";
import {
  createOrder,
  getOrders,
  getOrderById,
  updateOrderStatus,
  changeTable,
  cancelOrder,
  attendOrder,
  updateOrder,
  getBillingCustomer, markRefunded, applyPlusPrices
} from "./orders.controller";
import { authMiddleware } from "../../middlewares/auth";
import { announce, announceDishesLeft } from "../../config/live";
import { tenantMiddleware } from "../../middlewares/tenant";
import { authorize } from "../../middlewares/rbac";
import { Role } from "@prisma/client";

const router = Router();

// Apply auth and tenant middlewares to all routes
router.use(authMiddleware);
router.use(tenantMiddleware);
router.use(announce("orders", "tables"));

router.get("/", authorize([Role.RESTAURANT_OWNER, Role.CAJERO, Role.MOZO]), getOrders);
router.post("/", announceDishesLeft, authorize([Role.RESTAURANT_OWNER, Role.CAJERO, Role.MOZO]), createOrder);
// Billing data of the app customer who placed this order, so the cashier does not retype it
router.get("/:id/billing-customer", authorize([Role.RESTAURANT_OWNER, Role.CAJERO]), getBillingCustomer);
router.get("/:id", authorize([Role.RESTAURANT_OWNER, Role.CAJERO, Role.MOZO]), getOrderById);
router.put("/:id", announceDishesLeft, authorize([Role.RESTAURANT_OWNER, Role.CAJERO, Role.MOZO]), updateOrder);
router.put("/:id/status", authorize([Role.RESTAURANT_OWNER, Role.CAJERO, Role.PRODUCCION, Role.MOZO]), updateOrderStatus);
router.post("/:id/change-table", authorize([Role.RESTAURANT_OWNER, Role.CAJERO, Role.MOZO]), changeTable);
router.post("/:id/attend", authorize([Role.MOZO]), attendOrder);
router.post("/:id/plus", authorize([Role.RESTAURANT_OWNER, Role.CAJERO]), applyPlusPrices);
router.post("/:id/refund-done", authorize([Role.RESTAURANT_OWNER, Role.CAJERO]), markRefunded);
router.post("/:id/cancel", authorize([Role.RESTAURANT_OWNER, Role.CAJERO, Role.MOZO]), cancelOrder);

export default router;
