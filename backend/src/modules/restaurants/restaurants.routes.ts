import { NextFunction, Request, Response, Router } from "express";
import {
  getAllRestaurants,
  getRestaurantById,
  updateRestaurant,
  getMyBirthdayGift,
  getPublicRestaurantCatalog,
  getPublicRestaurantList,
  createPublicOrder,
  callWaiterFromTable,
  getTableOrderStatus,
  resolveMapsUrl,
  approveRestaurant,
  rejectRestaurant,
  reviewRestaurant,
} from "./restaurants.controller";
import { authMiddleware } from "../../middlewares/auth";
import { announce, announceDishesLeft } from "../../config/live";
import { authorize } from "../../middlewares/rbac";
import { Role } from "@prisma/client";
import { limitRequests } from "../../utils/rateLimit";

const router = Router();

const MINUTE_MS = 60 * 1000;
// People in the restaurant share its Wi-Fi, so they all come from one address: each table and each order counts apart
const byTable = (req: Request) => {
  const isOnline = req.body?.type === "DELIVERY" || req.body?.type === "TAKEOUT";
  return isOnline ? `${req.ip}` : `${req.ip}:${parseInt(req.body?.tableId, 10) || "-"}`;
};
const byOrder = (req: Request) => `${req.ip}:${req.params.orderId}`;
const limitPublicOrders = limitRequests(60, 15 * MINUTE_MS, "Demasiados pedidos desde esta conexión. Espera unos minutos.", byTable);
const limitWaiterCalls = limitRequests(30, 5 * MINUTE_MS, "Demasiados llamados desde esta conexión. Espera unos minutos.", byTable);
const limitOrderStatus = limitRequests(300, 5 * MINUTE_MS, "Demasiadas consultas desde esta conexión. Espera unos minutos.", byOrder);
const limitMapLookups = limitRequests(30, 15 * MINUTE_MS, "Demasiadas búsquedas de ubicación. Espera unos minutos.");

// The controllers check who may change it; this is only for the live notice
const byParam = (req: Request, _res: Response, next: NextFunction) => {
  req.restaurantId ??= Number(req.params.id) || undefined;
  next();
};

// Public routes for aggregator and client ordering
router.get("/public/list", getPublicRestaurantList);
router.get("/public/catalog/:slug", getPublicRestaurantCatalog);
router.get("/public/catalog/:slug/birthday-gift", authMiddleware, getMyBirthdayGift);
router.post("/public/catalog/:slug/order", limitPublicOrders, announce("orders", "tables"), announceDishesLeft, createPublicOrder);
router.post("/public/catalog/:slug/call-waiter", limitWaiterCalls, callWaiterFromTable);
router.get("/public/catalog/:slug/order-status/:orderId", limitOrderStatus, getTableOrderStatus);

// Private routes
router.post("/resolve-maps-url", authMiddleware, authorize([Role.RESTAURANT_OWNER]), limitMapLookups, resolveMapsUrl);
router.get("/", authMiddleware, authorize([Role.SUPER_ADMIN]), getAllRestaurants);
router.get("/:id", authMiddleware, getRestaurantById);
router.put("/:id", authMiddleware, byParam, announce("restaurant"), authorize([Role.SUPER_ADMIN, Role.RESTAURANT_OWNER]), updateRestaurant);

// Restaurant approval management (Super Admin only)
router.post("/:id/approve", authMiddleware, byParam, announce("restaurant"), authorize([Role.SUPER_ADMIN]), approveRestaurant);
router.post("/:id/reject", authMiddleware, byParam, announce("restaurant"), authorize([Role.SUPER_ADMIN]), rejectRestaurant);
router.post("/:id/review", authMiddleware, byParam, announce("restaurant"), authorize([Role.SUPER_ADMIN]), reviewRestaurant);

export default router;
