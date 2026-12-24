import { Router } from "express";
import { authMiddleware } from "../../middlewares/auth";
import { announceAdmin } from "../../config/live";
import { authorize } from "../../middlewares/rbac";
import { Role } from "@prisma/client";
import { SHOPPERS } from "../../utils/shoppers";
import { correctIdentity, resolveIdentityIssue } from "../identity/identity.controller";
import {
  submitSaaSOrder,
  getSaaSOrders,
  approveSaaSOrder,
  rejectSaaSOrder,
  getCustomers,
  toggleCustomerPlus,
  getMySaaSOrders,
  cancelMySaaSOrder,
  getSaaSPlans,
  createSaaSPlan,
  updateSaaSPlan,
  deleteSaaSPlan,
  deleteCustomer,
} from "./saas.controller";

const router = Router();

// Apply auth middleware to all SaaS routes
router.use(authMiddleware);

// Customer or driver submits a purchase request
router.post("/purchase", authorize(SHOPPERS), submitSaaSOrder);

// Retrieve logged-in user's orders
router.get("/my", authorize(SHOPPERS), getMySaaSOrders);
router.post("/my/:id/cancel", authorize(SHOPPERS), cancelMySaaSOrder);

// SaaS plans routes
router.get("/plans", getSaaSPlans); // Read access for all logged in users
router.post("/plans", announceAdmin("plans"), authorize([Role.SUPER_ADMIN]), createSaaSPlan);
router.put("/plans/:id", announceAdmin("plans"), authorize([Role.SUPER_ADMIN]), updateSaaSPlan);
router.delete("/plans/:id", announceAdmin("plans"), authorize([Role.SUPER_ADMIN]), deleteSaaSPlan);

// SuperAdmin endpoints
router.get("/orders", authorize([Role.SUPER_ADMIN]), getSaaSOrders);
router.post("/orders/:id/approve", authorize([Role.SUPER_ADMIN]), approveSaaSOrder);
router.post("/orders/:id/reject", authorize([Role.SUPER_ADMIN]), rejectSaaSOrder);
router.get("/customers", authorize([Role.SUPER_ADMIN]), getCustomers);
router.post("/customers/:id/toggle-plus", announceAdmin("accounts"), authorize([Role.SUPER_ADMIN]), toggleCustomerPlus);
router.put("/customers/:id/identity", announceAdmin("accounts"), authorize([Role.SUPER_ADMIN]), correctIdentity);
router.post("/customers/:id/identity-issue", announceAdmin("accounts"), authorize([Role.SUPER_ADMIN]), resolveIdentityIssue);
router.delete("/customers/:id", announceAdmin("accounts"), authorize([Role.SUPER_ADMIN]), deleteCustomer);

export default router;
