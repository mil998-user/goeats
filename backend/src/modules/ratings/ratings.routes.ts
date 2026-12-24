import { Router } from "express";
import { Role } from "@prisma/client";
import { authMiddleware } from "../../middlewares/auth";
import { authorize } from "../../middlewares/rbac";
import { tenantMiddleware } from "../../middlewares/tenant";
import { SHOPPERS } from "../../utils/shoppers";
import {
  getMyDriverRating,
  getMyRestaurantRatings,
  getPendingRating,
  rateCustomerAsDriver,
  rateOrderAsCustomer,
} from "./ratings.controller";

const router = Router();

router.use(authMiddleware);

router.get("/pending", authorize(SHOPPERS), getPendingRating);
router.post("/orders/:id(\\d+)", authorize(SHOPPERS), rateOrderAsCustomer);
router.post("/orders/:id(\\d+)/customer", authorize([Role.MOTORIZADO]), rateCustomerAsDriver);
router.get("/driver/me", authorize([Role.MOTORIZADO]), getMyDriverRating);
router.get(
  "/restaurant",
  tenantMiddleware,
  authorize([Role.RESTAURANT_OWNER, Role.CAJERO, Role.MOZO, Role.PRODUCCION]),
  getMyRestaurantRatings
);

export default router;
