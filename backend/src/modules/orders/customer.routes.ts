import { Router } from "express";
import { cancelMyOrder, getMyOrders, getCustomerStats, togglePlusSubscription } from "./customer.controller";
import { createAddress, deleteAddress, getMyAddresses, setDefaultAddress, updateAddress } from "./addresses.controller";
import { authMiddleware } from "../../middlewares/auth";
import { authorize } from "../../middlewares/rbac";
import { SHOPPERS } from "../../utils/shoppers";

const router = Router();

// What each person orders as a customer. Owners and couriers too
router.use(authMiddleware);
router.use(authorize(SHOPPERS));

router.get("/my-orders", getMyOrders);
router.get("/stats", getCustomerStats);
router.post("/:id(\\d+)/cancel", cancelMyOrder);
router.post("/toggle-plus", togglePlusSubscription);

router.get("/addresses", getMyAddresses);
router.post("/addresses", createAddress);
router.put("/addresses/:id(\\d+)", updateAddress);
router.post("/addresses/:id(\\d+)/default", setDefaultAddress);
router.delete("/addresses/:id(\\d+)", deleteAddress);

export default router;
