import { Router } from "express";
import {
  getDashboardData,
  getSalesReport,
  getProductSalesReport,
  getWaiterReport,
  getBranchesReport,
} from "./reports.controller";
import { authMiddleware } from "../../middlewares/auth";
import { tenantMiddleware } from "../../middlewares/tenant";
import { authorize, ownerOnly } from "../../middlewares/rbac";
import { Role } from "@prisma/client";

const router = Router();

// Apply auth and tenant middlewares to all routes
router.use(authMiddleware);
router.use(tenantMiddleware);

router.get("/dashboard", authorize([Role.RESTAURANT_OWNER, Role.CAJERO]), getDashboardData);
router.get("/sales", authorize([Role.RESTAURANT_OWNER, Role.CAJERO]), getSalesReport);
router.get("/products", authorize([Role.RESTAURANT_OWNER, Role.CAJERO]), getProductSalesReport);
router.get("/waiters", authorize([Role.RESTAURANT_OWNER, Role.CAJERO]), getWaiterReport);
router.get("/branches", ownerOnly, getBranchesReport);

export default router;
