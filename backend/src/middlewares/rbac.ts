import { Request, Response, NextFunction } from "express";
import { Role } from "@prisma/client";

// The manager of a branch works there like its owner. Ordering food as a customer is not part of it
const worksAs = (role: Role, allowed: Role[]) => (role === Role.ENCARGADO && !allowed.includes(Role.CUSTOMER) ? Role.RESTAURANT_OWNER : role);

export function authorize(allowedRoles: Role[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    // SUPER_ADMIN has access to everything
    if (req.user.role === Role.SUPER_ADMIN) {
      return next();
    }

    if (!allowedRoles.includes(worksAs(req.user.role, allowedRoles))) {
      return res.status(403).json({
        success: false,
        message: "Forbidden: You do not have permission to perform this action",
      });
    }

    next();
  };
}

// Branches and the subscription: only the owner, not even a manager
export function ownerOnly(req: Request, res: Response, next: NextFunction) {
  if (req.user?.role !== Role.RESTAURANT_OWNER || !req.user.restaurantId) {
    return res.status(403).json({ success: false, message: "Solo el dueño puede hacer esto." });
  }
  next();
}
