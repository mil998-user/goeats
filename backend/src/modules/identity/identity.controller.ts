import { NextFunction, Request, Response } from "express";
import { Role } from "@prisma/client";
import { prisma } from "../../config/database";
import { disconnectUser, notifyAccount } from "../../config/realtime";
import { canShop } from "../../utils/shoppers";
import { identityFromKey, identityKey, hasIdentity, readIdentity } from "../../utils/identity";
import { closeDevices } from "../devices/devices.service";
import { createPendingRestaurant } from "../auth/restaurantSignup";
import { NotificationService } from "../notifications/notification.service";
import { findIdentityHolder, IDENTITY_TAKEN, identityData, isIdentityOverdue, logIdentity, needsIdentity, startIdentityClock } from "./identity.service";

const fail = (res: Response, status: number, message: string) => res.status(status).json({ success: false, message });

// First step of the sign up: it only says whether it is free, never whose it is
export async function checkIdentity(req: Request, res: Response, next: NextFunction) {
  try {
    const read = readIdentity(req.body ?? {});
    if ("error" in read) return fail(res, 400, read.error);
    if (await findIdentityHolder(read.identity)) return res.status(409).json(IDENTITY_TAKEN);
    return res.json({ success: true });
  } catch (error) {
    next(error);
  }
}

// What the account still has to do, and how its request to work with GoEats is going
export async function getAccountStatus(req: Request, res: Response, next: NextFunction) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.userId },
      include: { restaurant: { select: { name: true, slug: true } }, application: { select: { name: true, status: true } } },
    });
    if (!user) return fail(res, 404, "Usuario no encontrado");
    const dueAt = await startIdentityClock(user);
    const request = user.application
      ? { kind: "restaurant", name: user.application.name, status: user.application.status, note: user.requestNote }
      : user.requestedRole
        ? { kind: "driver", name: null, status: "PENDING", note: null }
        : user.requestNote && user.role === Role.CUSTOMER
          ? { kind: "driver", name: null, status: "REJECTED", note: user.requestNote }
          : null;
    return res.json({
      success: true,
      identity: { needed: needsIdentity(user), blocked: isIdentityOverdue(user), dueAt: needsIdentity(user) ? dueAt : null, inReview: !!user.identityIssue },
      request,
      role: user.role,
      restaurantId: user.restaurantId,
      restaurantName: user.restaurant?.name ?? null,
      restaurantSlug: user.restaurant?.slug ?? null,
    });
  } catch (error) {
    next(error);
  }
}

// An older account completes it, only once. If it is in another account, GoEats decides
export async function completeIdentity(req: Request, res: Response, next: NextFunction) {
  try {
    const read = readIdentity(req.body ?? {});
    if ("error" in read) return fail(res, 400, read.error);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.userId } });
    if (!canShop(user.role)) return fail(res, 403, "Esta cuenta es de trabajo y no necesita cédula.");
    if (hasIdentity(user)) return fail(res, 409, "Tu identificación ya está guardada. Si tiene un error, escríbenos.");
    if (await findIdentityHolder(read.identity, user.id)) {
      await prisma.user.update({ where: { id: user.id }, data: { identityIssue: identityKey(read.identity) } });
      notifyAccount(req.app.get("io"), user.id);
      return res.status(202).json({ success: true, inReview: true, message: "Esa identificación ya está en otra cuenta. El equipo de GoEats lo va a revisar; mientras tanto sigues usando la tuya." });
    }
    const updated = await prisma.user.update({ where: { id: user.id }, data: identityData(user, read.identity) });
    notifyAccount(req.app.get("io"), user.id); // Its other open screens stop asking
    return res.json({ success: true, inReview: false, message: "Listo, tu cuenta está completa.", cedula: updated.cedula, passport: updated.passport, billingRuc: updated.billingRuc });
  } catch (error) {
    next(error);
  }
}

// ---------- A customer who wants to work, with the same account ----------
async function getApplicant(userId: number) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { application: true } });
  const waiting = user.requestedRole || (user.application && user.application.status !== "REJECTED");
  const problem = user.role !== Role.CUSTOMER
    ? "Tu cuenta ya trabaja con GoEats."
    : !hasIdentity(user)
      ? "Primero completa tu cédula o pasaporte."
      : waiting
        ? "Ya tienes una solicitud en revisión."
        : null;
  return { user, problem };
}

export async function becomeDriver(req: Request, res: Response, next: NextFunction) {
  try {
    const { user, problem } = await getApplicant(req.user!.userId);
    if (problem) return fail(res, 409, problem);
    const vehicleType = String(req.body?.vehicleType ?? "");
    const vehiclePlate = String(req.body?.vehiclePlate ?? "").toUpperCase().trim();
    if (!["MOTO", "BICI", "AUTO"].includes(vehicleType)) return fail(res, 400, "Elige tu vehículo.");
    if (vehicleType !== "BICI" && !/^[A-Z0-9-]{5,9}$/.test(vehiclePlate)) return fail(res, 400, "Escribe la placa del vehículo (ej. ABC-1234).");
    if (!user.phone) return fail(res, 400, "Agrega tu celular en tu perfil para poder contactarte.");
    const { count } = await prisma.user.updateMany({
      where: { id: user.id, role: Role.CUSTOMER, requestedRole: null },
      data: { requestedRole: Role.MOTORIZADO, requestNote: null, vehicleType, vehiclePlate: vehicleType === "BICI" ? null : vehiclePlate },
    });
    if (count === 0) return fail(res, 409, "Ya tienes una solicitud en revisión.");
    if (user.application) await prisma.restaurant.update({ where: { id: user.application.id }, data: { applicantId: null } });
    if (user.email) NotificationService.notifyDriverWelcome({ id: user.id, name: user.name, email: user.email }).catch((e) => console.warn("[Email] Error driver request:", e));
    return res.status(201).json({ success: true, message: "Recibimos tu solicitud. Te avisaremos cuando la aprueben." });
  } catch (error) {
    next(error);
  }
}

export async function becomeOwner(req: Request, res: Response, next: NextFunction) {
  try {
    const { user, problem } = await getApplicant(req.user!.userId);
    if (problem) return fail(res, 409, problem);
    const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
    const [name, address, phone, slug] = [text(req.body?.restaurantName), text(req.body?.address), text(req.body?.phone), text(req.body?.slug).toLowerCase()];
    if (name.length < 2 || name.length > 150) return fail(res, 400, "Escribe el nombre de tu restaurante.");
    if (address.length < 5 || address.length > 190) return fail(res, 400, "Escribe la dirección del local.");
    if (!/^\+?\d[\d ()-]{6,19}$/.test(phone)) return fail(res, 400, "Revisa el teléfono del local.");
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 100) return fail(res, 400, "El enlace solo puede tener letras, números y guiones.");
    if (await prisma.restaurant.findUnique({ where: { slug }, select: { id: true } })) return fail(res, 409, "Ese enlace del restaurante ya está en uso. Prueba con otro.");
    const restaurant = await prisma.$transaction(async (tx) => {
      // The rejected request stays in the list of the administrator, without its person
      if (user.application) await tx.restaurant.update({ where: { id: user.application.id }, data: { applicantId: null } });
      await tx.user.update({ where: { id: user.id }, data: { requestNote: null } });
      return createPendingRestaurant(tx, { name, slug, address, phone, applicantId: user.id });
    });
    if (user.email) {
      NotificationService.notifyRestaurantApplicationReceived({ id: restaurant.id, name }, { id: user.id, name: user.name, email: user.email })
        .catch((e) => console.warn("[Email] Error restaurant request:", e));
    }
    return res.status(201).json({ success: true, message: "Recibimos tu solicitud. Te avisaremos cuando la aprueben." });
  } catch (error) {
    next(error);
  }
}

// ---------- Administrator ----------
export async function correctIdentity(req: Request, res: Response, next: NextFunction) {
  try {
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    if (reason.length < 5) return fail(res, 400, "Escribe el motivo del cambio (al menos 5 letras).");
    const read = readIdentity(req.body ?? {});
    if ("error" in read) return fail(res, 400, read.error);
    const user = await prisma.user.findUnique({ where: { id: Number(req.params.id) || 0 } });
    if (!user || !canShop(user.role)) return fail(res, 404, "Cuenta no encontrada.");
    const holder = await findIdentityHolder(read.identity, user.id);
    if (holder) return fail(res, 409, `Esa identificación es de ${holder.name} (@${holder.username}).`);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: identityData(user, read.identity) });
      await logIdentity(tx, { userId: user.id, byUserId: req.user!.userId, before: user, after: read.identity, reason });
    });
    notifyAccount(req.app.get("io"), user.id);
    return res.json({ success: true, message: "Identificación corregida." });
  } catch (error) {
    next(error);
  }
}

// Two accounts of the same person: the one that works stays and the customer one closes, keeping its Plus.
// Or it was a mistake, and the person is asked again
export async function resolveIdentityIssue(req: Request, res: Response, next: NextFunction) {
  try {
    const samePerson = req.body?.samePerson;
    if (typeof samePerson !== "boolean") return fail(res, 400, "Di si es la misma persona.");
    const user = await prisma.user.findUnique({ where: { id: Number(req.params.id) || 0 } });
    if (!user?.identityIssue) return fail(res, 404, "Ese caso ya se resolvió.");
    const identity = identityFromKey(user.identityIssue);
    const io = req.app.get("io");
    const byUserId = req.user!.userId;

    if (!samePerson) {
      await prisma.user.update({ where: { id: user.id }, data: { identityIssue: null, identityDueAt: null } });
      await logIdentity(prisma, { userId: user.id, byUserId, before: user, after: null, reason: "No es la misma persona: debe escribir su identificación" });
      notifyAccount(io, user.id);
      return res.json({ success: true, message: "Se le pedirá su identificación otra vez." });
    }

    const holder = await findIdentityHolder(identity, user.id);
    if (holder) {
      if (holder.role !== Role.CUSTOMER) return fail(res, 409, `La otra cuenta (@${holder.username}) también trabaja en GoEats. Resuélvelo con la persona y corrige la identificación.`);
      const [open, wallet, waiting, payments, request] = await Promise.all([
        prisma.order.count({ where: { customerId: holder.id, status: { notIn: ["DELIVERED", "CANCELLED"] } } }),
        prisma.user.findUniqueOrThrow({ where: { id: holder.id }, select: { walletBalance: true, requestedRole: true } }),
        prisma.saaSOrder.count({ where: { userId: holder.id, status: "PENDING" } }),
        prisma.paymentIntent.count({ where: { userId: holder.id, status: { in: ["OPEN", "CONFIRMING", "REVIEW"] } } }),
        prisma.restaurant.count({ where: { applicantId: holder.id } }),
      ]);
      if (open > 0) return fail(res, 409, "La otra cuenta tiene un pedido en curso. Espera a que termine.");
      if (waiting + payments > 0) return fail(res, 409, "La otra cuenta tiene un pago en revisión. Resuélvelo primero.");
      if (Math.abs(wallet.walletBalance) > 0.009) return fail(res, 409, "La otra cuenta tiene saldo. Primero hay que liquidarlo.");
      if (wallet.requestedRole || request > 0) return fail(res, 409, "La otra cuenta tiene una solicitud para trabajar. Resuélvela primero.");
    }

    await prisma.$transaction(async (tx) => {
      if (holder) {
        const other = await tx.user.findUniqueOrThrow({ where: { id: holder.id } });
        await tx.user.update({ where: { id: other.id }, data: { cedula: null, passport: null, isActive: false, isPlus: false } });
        await tx.saaSOrder.updateMany({ where: { userId: other.id, type: "PLUS_SUBSCRIPTION" }, data: { userId: user.id } });
        if (other.isPlus) await tx.user.update({ where: { id: user.id }, data: { isPlus: true } });
        await logIdentity(tx, { userId: other.id, byUserId, before: other, after: null, reason: `Misma persona que @${user.username}: cuenta cerrada` });
      }
      await tx.user.update({ where: { id: user.id }, data: identityData(user, identity) });
      await logIdentity(tx, { userId: user.id, byUserId, before: user, after: identity, reason: holder ? `Misma persona que @${holder.username}` : "Confirmada" });
    });
    if (holder) {
      await closeDevices(io, { userId: holder.id });
      disconnectUser(io, holder.id);
    }
    notifyAccount(io, user.id);
    return res.json({ success: true, message: holder ? `Listo. Queda @${user.username} y se cerró @${holder.username}.` : "Listo, la cuenta está completa." });
  } catch (error) {
    next(error);
  }
}
