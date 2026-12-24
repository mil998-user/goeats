import { Router } from "express";
import { Role } from "@prisma/client";
import { authMiddleware } from "../../middlewares/auth";
import { tenantMiddleware } from "../../middlewares/tenant";
import { authorize } from "../../middlewares/rbac";
import { copyOrder, createTest, getPrinting, markDone, takeJob, takeNext, updateMode, updateSettings, updateStation } from "./printing.controller";

const router = Router();
router.use(authMiddleware);
router.use(tenantMiddleware);

const OWNER = authorize([Role.RESTAURANT_OWNER]);
const REGISTER = authorize([Role.RESTAURANT_OWNER, Role.CAJERO]);
const FLOOR = authorize([Role.RESTAURANT_OWNER, Role.CAJERO, Role.MOZO]);

router.get("/", authorize([Role.RESTAURANT_OWNER, Role.CAJERO, Role.MOZO, Role.PRODUCCION]), getPrinting);
router.put("/mode", OWNER, updateMode);
router.put("/settings", OWNER, updateSettings);
router.put("/station", REGISTER, updateStation);
router.post("/test", OWNER, createTest);
router.post("/jobs/next", FLOOR, takeNext);
router.post("/jobs/:id(\\d+)/claim", FLOOR, takeJob);
router.post("/jobs/:id(\\d+)/done", FLOOR, markDone);
router.post("/orders/:id(\\d+)/copy", FLOOR, copyOrder);

export default router;
