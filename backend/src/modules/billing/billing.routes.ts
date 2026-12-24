import { Router } from "express";
import { Role } from "@prisma/client";
import { authMiddleware } from "../../middlewares/auth";
import { announce } from "../../config/live";
import { authorize } from "../../middlewares/rbac";
import { tenantMiddleware } from "../../middlewares/tenant";
import { deleteSignature, getIssuer, saveIssuer, saveSignature } from "./billing.controller";

const router = Router();

// Tax data and signature: only the owner
router.use(authMiddleware, tenantMiddleware, authorize([Role.RESTAURANT_OWNER]), announce("billing"));

router.get("/issuer", getIssuer);
router.put("/issuer", saveIssuer);
router.put("/issuer/signature", saveSignature);
router.delete("/issuer/signature", deleteSignature);

export default router;
