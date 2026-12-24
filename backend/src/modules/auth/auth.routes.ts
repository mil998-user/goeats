import { Router } from "express";
import {
  login,
  registerOwner,
  registerStaff,
  getProfile,
  updateProfile,
  registerCustomer,
  registerDriver,
  resetDatabase,
  getStaff,
  updateStaff,
  deleteStaff,
  socialLogin,
  savePreferences,
  deleteMyAccount,
  logout,
  refresh,
} from "./auth.controller";
import { checkResetLink, forgotPassword, resetPassword } from "./passwordRecovery.controller";
import { authMiddleware } from "../../middlewares/auth";
import { announce, announceAdmin } from "../../config/live";
import { tenantMiddleware } from "../../middlewares/tenant";
import { authorize } from "../../middlewares/rbac";
import { Role } from "@prisma/client";
import { becomeDriver, becomeOwner, checkIdentity, completeIdentity, getAccountStatus } from "../identity/identity.controller";
import { limitRequests } from "../../utils/rateLimit";

const router = Router();

const HOUR_MS = 60 * 60 * 1000;
const limitRegistrations = limitRequests(20, HOUR_MS, "Demasiados registros desde esta conexión. Intenta más tarde.");
const limitSocialLogin = limitRequests(30, HOUR_MS / 4, "Demasiados intentos. Espera unos minutos.");

const limitForgotPassword = limitRequests(30, HOUR_MS, "Demasiados pedidos de enlace desde esta conexión. Intenta más tarde.");
const limitResetPassword = limitRequests(60, HOUR_MS, "Demasiados intentos. Espera unos minutos.");

router.post("/login", login);
router.post("/forgot-password", limitForgotPassword, forgotPassword);
router.post("/reset-password", limitResetPassword, resetPassword);
router.post("/reset-password/check", limitResetPassword, checkResetLink);
router.post("/logout", authMiddleware, logout);
router.post("/refresh", limitRequests(300, HOUR_MS, "Demasiados intentos. Espera un momento."), refresh);
router.post("/social-login", limitSocialLogin, socialLogin);
router.post("/preferences", authMiddleware, savePreferences);
// One person, one account
router.post("/check-identity", limitRequests(40, HOUR_MS, "Demasiados intentos. Espera unos minutos."), checkIdentity);
router.get("/account-status", authMiddleware, getAccountStatus);
router.post("/identity", authMiddleware, limitRequests(20, HOUR_MS, "Demasiados intentos. Espera unos minutos."), announceAdmin("accounts"), completeIdentity);
router.post("/become-driver", authMiddleware, announceAdmin("accounts"), becomeDriver);
router.post("/become-owner", authMiddleware, limitRegistrations, announceAdmin("accounts"), becomeOwner);

router.post("/register-owner", announceAdmin("accounts"), limitRegistrations, registerOwner);
router.post("/register-customer", announceAdmin("accounts"), limitRegistrations, registerCustomer);
router.post("/register-driver", announceAdmin("accounts"), limitRegistrations, registerDriver);

// Protected staff routes
router.post(
  "/register-staff",
  authMiddleware,
  tenantMiddleware,
  announce("staff"),
  authorize([Role.RESTAURANT_OWNER]),
  registerStaff
);
router.get(
  "/staff",
  authMiddleware,
  tenantMiddleware,
  authorize([Role.RESTAURANT_OWNER]),
  getStaff
);
router.put(
  "/staff/:id",
  authMiddleware,
  tenantMiddleware,
  announce("staff"),
  authorize([Role.RESTAURANT_OWNER]),
  updateStaff
);
router.delete(
  "/staff/:id",
  authMiddleware,
  tenantMiddleware,
  announce("staff"),
  authorize([Role.RESTAURANT_OWNER]),
  deleteStaff
);

// Get logged-in user profile
router.get("/profile", authMiddleware, getProfile);
router.put("/profile", authMiddleware, updateProfile);
router.delete("/profile", authMiddleware, deleteMyAccount);
router.delete("/account", authMiddleware, deleteMyAccount);

// Reset database transactions (superadmin only, off unless enabled in .env)
router.post("/reset-database", authMiddleware, authorize([Role.SUPER_ADMIN]), resetDatabase);

export default router;
