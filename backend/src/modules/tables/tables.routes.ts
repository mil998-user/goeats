import { Router } from "express";
import {
  getDiningAreas,
  createDiningArea,
  updateDiningArea,
  deleteDiningArea,
  createTable,
  updateTable,
  deleteTable,
  getQrKeys,
  renewQrKey,
} from "./tables.controller";
import { joinTables, separateTable } from "./tableGroups.controller";
import { authMiddleware } from "../../middlewares/auth";
import { announce } from "../../config/live";
import { tenantMiddleware } from "../../middlewares/tenant";
import { authorize } from "../../middlewares/rbac";
import { Role } from "@prisma/client";

const router = Router();

// Apply auth and tenant middlewares to all routes
router.use(authMiddleware);
router.use(tenantMiddleware);
router.use(announce("tables", "orders"));

// Dining Areas routes
router.get("/dining-areas", authorize([Role.RESTAURANT_OWNER, Role.CAJERO, Role.MOZO]), getDiningAreas);
router.post("/dining-areas", authorize([Role.RESTAURANT_OWNER]), createDiningArea);
router.put("/dining-areas/:id", authorize([Role.RESTAURANT_OWNER]), updateDiningArea);
router.delete("/dining-areas/:id", authorize([Role.RESTAURANT_OWNER]), deleteDiningArea);

// QR codes of the tables: the waiter does not handle them
router.get("/qr-keys", authorize([Role.RESTAURANT_OWNER, Role.CAJERO]), getQrKeys);
router.post("/:id(\\d+)/qr-key", authorize([Role.RESTAURANT_OWNER]), renewQrKey);

// Tables routes
router.post("/", authorize([Role.RESTAURANT_OWNER]), createTable);
router.put("/:id", authorize([Role.RESTAURANT_OWNER, Role.CAJERO, Role.MOZO]), updateTable);
router.post("/join", authorize([Role.RESTAURANT_OWNER, Role.CAJERO, Role.MOZO]), joinTables);
router.post("/:id(\\d+)/separate", authorize([Role.RESTAURANT_OWNER, Role.CAJERO, Role.MOZO]), separateTable);
router.delete("/:id", authorize([Role.RESTAURANT_OWNER]), deleteTable);

export default router;
