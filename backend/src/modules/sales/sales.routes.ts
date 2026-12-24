import { Router } from "express";
import { emitSale, getSales, getSaleById, getSalesHistory, getInvoicePdf, invoiceSale } from "./sales.controller";
import { authMiddleware } from "../../middlewares/auth";
import { announce } from "../../config/live";
import { tenantMiddleware } from "../../middlewares/tenant";
import { authorize } from "../../middlewares/rbac";
import { Role } from "@prisma/client";

const router = Router();

// Apply auth and tenant middlewares to all routes
router.use(authMiddleware);
router.use(tenantMiddleware);
router.use(announce("orders", "registers", "tables"));

router.get("/", authorize([Role.RESTAURANT_OWNER, Role.CAJERO]), getSales);
router.post("/", authorize([Role.RESTAURANT_OWNER, Role.CAJERO]), emitSale);
router.get("/history", authorize([Role.RESTAURANT_OWNER, Role.CAJERO]), getSalesHistory);
router.get("/:id", authorize([Role.RESTAURANT_OWNER, Role.CAJERO]), getSaleById);
router.get("/invoices/:id/pdf", authorize([Role.RESTAURANT_OWNER, Role.CAJERO]), getInvoicePdf);
router.post("/:id/invoice", authorize([Role.RESTAURANT_OWNER, Role.CAJERO]), invoiceSale);

export default router;
