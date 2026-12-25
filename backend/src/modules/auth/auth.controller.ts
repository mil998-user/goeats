import { readBirthDate, writeBirthDate } from "../../utils/birthdayGift";
import { Request, Response, NextFunction } from "express";
import bcrypt from "bcrypt";
import crypto from "crypto";
import { prisma } from "../../config/database";
import { isClosed } from "../../utils/branches";
import { canShop } from "../../utils/shoppers";
import { env } from "../../config/env";
import { isLocalDatabase } from "../../config/databaseUrl";
import { Role } from "@prisma/client";
import { sendWelcomeEmail } from "../../services/email";
import { NotificationService } from "../notifications/notification.service";
import { verifyGoogleToken, verifyFacebookToken } from "../../services/oauth";
import { safeDeleteUser } from "./user-cleanup.service";
import { AttemptLimiter, sendTooManyAttempts } from "../../utils/rateLimit";
import {
  getAccountError,
  getPasswordError,
  isValidEmail,
  isValidRuc,
  normalizeIdentification,
} from "../../utils/validation";
import { deliveryFields, readAddress, saveProfileAddressAsDefault } from "../orders/addresses.controller";

// One account per e-mail: someone else's address can't be used to register
async function isEmailTaken(email: unknown) {
  if (typeof email !== "string" || !email.trim()) return false;
  return !!(await prisma.user.findFirst({ where: { email: email.trim() }, select: { id: true } }));
}
const EMAIL_TAKEN = "Ya existe una cuenta con este correo. Inicia sesión o usa otro correo.";

import { customerUsername, findAccounts } from "./account";
import { createPendingRestaurant } from "./restaurantSignup";
import { readIdentity } from "../../utils/identity";
import { findIdentityHolder, IDENTITY_TAKEN } from "../identity/identity.service";
import { hideRestaurantSecrets } from "../../utils/safeRestaurant";
import { revokeToken } from "../../config/session";
import { closeDevices, keepOnlyThisDevice, openSession, refreshSession } from "../devices/devices.service";
import { disconnectUser } from "../../config/realtime";


export const SALT_ROUNDS = 10;
const BIRTH_DATE_MESSAGE = "Revisa tu fecha de nacimiento.";
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
// Failed attempts count for the account, whatever name was typed
const accountKey = (userId: number) => `#${userId}`;
const loginByConnectionAndUser = new AttemptLimiter(8, LOGIN_WINDOW_MS);
const loginByUser = new AttemptLimiter(30, LOGIN_WINDOW_MS);
const loginByConnection = new AttemptLimiter(50, LOGIN_WINDOW_MS);

// After choosing a new password by e-mail, the earlier failed attempts no longer block the person
export function clearLoginAttempts(connectionKey: string, userId: number) {
  loginByConnectionAndUser.reset(`${connectionKey}|${accountKey(userId)}`);
  loginByUser.reset(accountKey(userId));
}

export async function login(req: Request, res: Response, next: NextFunction) {
  try {
    const { username, password } = req.body;

    if (typeof username !== "string" || typeof password !== "string" || !username || !password) {
      return res.status(400).json({ success: false, message: "Username and password are required" });
    }

    const connectionKey = req.ip || "unknown";
    const tooMany = (seconds: number) => sendTooManyAttempts(res, seconds, "Demasiados intentos fallidos. Espera unos minutos e intenta de nuevo.");
    const blocked = loginByConnection.retryAfter(connectionKey);
    if (blocked > 0) return tooMany(blocked);

    const accounts = await findAccounts(username.slice(0, 191));
    const userKeys = accounts.length ? accounts.map((account) => accountKey(account.id)) : [username.trim().toLowerCase()];
    const retryAfter = Math.max(...userKeys.flatMap((key) => [loginByConnectionAndUser.retryAfter(`${connectionKey}|${key}`), loginByUser.retryAfter(key)]));
    if (retryAfter > 0) return tooMany(retryAfter);

    // Counted before checking the password, so parallel attempts can't slip through
    for (const key of userKeys) {
      loginByConnectionAndUser.hit(`${connectionKey}|${key}`);
      loginByUser.hit(key);
    }
    loginByConnection.hit(connectionKey);

    let user: (typeof accounts)[number] | undefined;
    for (const account of accounts) {
      if (await bcrypt.compare(password, account.password)) {
        user = account;
        break;
      }
    }
    if (!user) {
      return res.status(401).json({ success: false, message: "Los datos o la contraseña no son correctos." });
    }

    clearLoginAttempts(connectionKey, user.id);
    loginByConnection.forgive(connectionKey);

    // Pending, rejected and suspended accounts each get their own message
    if (!user.isActive) {
      if (user.role === Role.MOTORIZADO) {
        // Someone who already worked was approved before: now the account is paused
        const worked = await prisma.walletTransaction.count({ where: { userId: user.id } });
        return res.status(403).json(
          worked > 0
            ? { success: false, message: "Tu cuenta de repartidor está suspendida. Comunícate con GoEats para saber el motivo." }
            : {
                success: false,
                pendingApproval: true,
                message: "Tu cuenta de repartidor está en revisión. Te avisaremos por correo cuando la aprueben.",
              }
        );
      }
      if (user.role === Role.RESTAURANT_OWNER && user.restaurant?.status === "REJECTED") {
        return res.status(403).json({ success: false, message: "La solicitud de tu restaurante fue rechazada por el equipo administrativo." });
      }
      if (user.role === Role.RESTAURANT_OWNER && user.restaurant && user.restaurant.status !== "PENDING" && user.restaurant.status !== "UNDER_REVIEW") {
        return res.status(403).json({ success: false, message: "Tu cuenta está suspendida. Comunícate con GoEats." });
      }
      if (user.role === Role.RESTAURANT_OWNER) {
        return res.status(403).json({
          success: false,
          pendingApproval: true,
          message: "La solicitud de tu restaurante está en proceso de revisión por el equipo administrativo. Te notificaremos por correo electrónico una vez aprobada.",
        });
      }
      return res.status(403).json({
        success: false,
        message: "Tu cuenta se encuentra inactiva o suspendida. Por favor, comunícate con el administrador.",
      });
    }

    // Everyone of a rejected, suspended or switched-off restaurant stays out
    if (user.restaurant && user.role !== Role.RESTAURANT_OWNER && (isClosed(user.restaurant) || ["PENDING", "UNDER_REVIEW"].includes(user.restaurant.status))) {
      return res.status(403).json({ success: false, message: "Tu restaurante no está activo en GoEats. Pregúntale al dueño." });
    }
    if (user.role === Role.RESTAURANT_OWNER && user.restaurant && (user.restaurant.status === "SUSPENDED" || !user.restaurant.isActive) && user.restaurant.status !== "PENDING" && user.restaurant.status !== "UNDER_REVIEW") {
      return res.status(403).json({ success: false, message: "Tu restaurante está suspendido o desactivado. Comunícate con GoEats." });
    }
    if (user.role === Role.RESTAURANT_OWNER && user.restaurant) {
      if (user.restaurant.status === "PENDING" || user.restaurant.status === "UNDER_REVIEW") {
        return res.status(403).json({
          success: false,
          pendingApproval: true,
          message: "La solicitud de tu restaurante está en proceso de revisión por el equipo administrativo. Te notificaremos por correo electrónico una vez aprobada.",
        });
      }
      if (user.restaurant.status === "REJECTED") {
        return res.status(403).json({
          success: false,
          message: "La solicitud de tu restaurante fue rechazada por el equipo administrativo.",
        });
      }
    }

    // Generate JWT token
    const { token, refreshToken } = await openSession(req, user);

    const rawPreferences = (user as any).preferencesJson;
    let preferences: string[] = [];
    if (rawPreferences) {
      try {
        preferences = JSON.parse(rawPreferences);
      } catch (e) {
        preferences = [];
      }
    }

    return res.status(200).json({
      success: true,
      token,
      refreshToken,
      user: {
        id: user.id,
        username: user.username,
        name: user.name,
        role: user.role,
        cedula: user.cedula || null,
        passport: user.passport,
        birthDate: writeBirthDate(user.birthDate),
        billingRuc: user.billingRuc,
        walletBalance: user.walletBalance,
        restaurantId: user.restaurantId,
        restaurantName: user.restaurant?.name || null,
        restaurantSlug: user.restaurant?.slug || null,
        isPlus: user.isPlus,
        preferences,
        phone: user.phone,
        deliveryAddress: user.deliveryAddress,
        deliveryLatitude: user.deliveryLatitude,
        deliveryLongitude: user.deliveryLongitude,
        deliveryFloorApartment: user.deliveryFloorApartment,
        deliverySecondaryStreet: user.deliverySecondaryStreet,
        deliveryReferences: user.deliveryReferences,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function registerOwner(req: Request, res: Response, next: NextFunction) {
  try {
    const { username, password, name, email, phone, restaurantName, slug, address } = req.body;

    if (!username || !password || !name || !restaurantName || !slug) {
      return res.status(400).json({
        success: false,
        message: "Username, password, name, restaurantName, and slug are required",
      });
    }

    const accountError = getAccountError({ username, password, name, email, phone });
    if (accountError) {
      return res.status(400).json({ success: false, message: accountError });
    }

    const read = readIdentity(req.body);
    if ("error" in read) return res.status(400).json({ success: false, message: read.error });
    if (await findIdentityHolder(read.identity)) return res.status(409).json(IDENTITY_TAKEN);

    // Check if user already exists
    const existingUser = await prisma.user.findUnique({ where: { username } });
    if (existingUser) {
      return res.status(400).json({ success: false, message: "El nombre de usuario ya está en uso." });
    }
    if (await isEmailTaken(email)) {
      return res.status(409).json({ success: false, message: EMAIL_TAKEN });
    }

    // Check if restaurant slug already exists
    const existingRestaurant = await prisma.restaurant.findUnique({ where: { slug } });
    if (existingRestaurant) {
      return res.status(400).json({ success: false, message: "Restaurant slug is already taken" });
    }

    const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);

    // Run in a transaction to create both the restaurant and the owner user
    const result = await prisma.$transaction(async (tx) => {
      const restaurant = await createPendingRestaurant(tx, { name: restaurantName, slug: slug.toLowerCase().trim(), address, phone });

      const user = await tx.user.create({
        data: {
          username,
          password: hashedPassword,
          name,
          email,
          phone: phone || null,
          ...read.identity,
          role: Role.RESTAURANT_OWNER,
          restaurantId: restaurant.id,
          isActive: false, // RESTAURANTE: Requiere aprobación previa del SuperAdmin
        },
      });

      return { user, restaurant };
    });

    if (result.user.email) {
      NotificationService.notifyRestaurantApplicationReceived(
        { id: result.restaurant.id, name: result.restaurant.name },
        { id: result.user.id, name: result.user.name, email: result.user.email }
      ).catch((err) => console.warn("[Notification] Error restaurante recibido:", err));
    }

    return res.status(201).json({
      success: true,
      message: "Restaurant and owner registered successfully",
      restaurant: result.restaurant,
      user: {
        id: result.user.id,
        username: result.user.username,
        name: result.user.name,
        role: result.user.role,
        restaurantId: result.user.restaurantId,
      },
    });
  } catch (error) {
    next(error);
  }
}

const STAFF: Role[] = [Role.CAJERO, Role.PRODUCCION, Role.MOZO, Role.ENCARGADO];
// A manager runs the staff of the branch, but not the other managers
const staffFor = (req: Request) => (req.user?.role === Role.ENCARGADO ? STAFF.filter((role) => role !== Role.ENCARGADO) : STAFF);

async function getManagerError(req: Request, role: Role) {
  if (role !== Role.ENCARGADO) return null;
  if (req.user?.role === Role.ENCARGADO) return { status: 403, message: "Solo el dueño puede nombrar encargados." };
  const branch = await prisma.restaurant.findFirst({ where: { id: req.restaurantId, parentId: { not: null } }, select: { id: true } });
  return branch ? null : { status: 400, message: "Los encargados son para las sucursales." };
}

export async function registerStaff(req: Request, res: Response, next: NextFunction) {
  try {
    const { username, password, name, email, role } = req.body;
    const currentRestaurantId = req.restaurantId;

    if (!username || !password || !name || !role) {
      return res.status(400).json({ success: false, message: "Username, password, name, and role are required" });
    }

    const accountError = getAccountError({ username, password, name, email });
    if (accountError) {
      return res.status(400).json({ success: false, message: accountError });
    }

    // Restaurant staff only: drivers and customers have their own sign-up and approval
    if (!STAFF.includes(role)) {
      return res.status(400).json({ success: false, message: "Invalid staff role specified" });
    }

    if (!currentRestaurantId) {
      return res.status(400).json({ success: false, message: "Restaurant context is missing" });
    }
    const managerError = await getManagerError(req, role);
    if (managerError) return res.status(managerError.status).json({ success: false, message: managerError.message });

    // Check if user already exists
    const existingUser = await prisma.user.findUnique({ where: { username } });
    if (existingUser) {
      return res.status(400).json({ success: false, message: "El nombre de usuario ya está en uso." });
    }
    if (await isEmailTaken(email)) {
      return res.status(409).json({ success: false, message: EMAIL_TAKEN });
    }

    const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);

    const user = await prisma.user.create({
      data: {
        username,
        password: hashedPassword,
        name,
        email,
        role,
        restaurantId: currentRestaurantId,
      },
    });

    return res.status(201).json({
      success: true,
      message: "Staff member registered successfully",
      user: {
        id: user.id,
        username: user.username,
        name: user.name,
        role: user.role,
        restaurantId: user.restaurantId,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getProfile(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const user = await prisma.user.findUnique({
      where: { id: req.user.userId },
      include: { restaurant: true },
    });

    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    const rawPreferences = (user as any).preferencesJson;
    let preferences: string[] = [];
    if (rawPreferences) {
      try {
        preferences = JSON.parse(rawPreferences);
      } catch (e) {
        preferences = [];
      }
    }

    return res.status(200).json({
      success: true,
      user: {
        id: user.id,
        username: user.username,
        name: user.name,
        email: user.email,
        phone: (user as any).phone || null,
        role: user.role,
        cedula: user.cedula || null,
        passport: user.passport,
        birthDate: writeBirthDate(user.birthDate),
        billingRuc: user.billingRuc,
        walletBalance: user.walletBalance,
        restaurantId: user.restaurantId,
        restaurant: user.restaurant ? hideRestaurantSecrets(user.restaurant) : null,
        isPlus: user.isPlus,
        createdAt: user.createdAt,
        preferences,
        deliveryAddress: user.deliveryAddress,
        deliveryLatitude: user.deliveryLatitude,
        deliveryLongitude: user.deliveryLongitude,
        deliveryFloorApartment: user.deliveryFloorApartment,
        deliverySecondaryStreet: user.deliverySecondaryStreet,
        deliveryReferences: user.deliveryReferences,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function updateProfile(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "No autorizado" });
    }

    const userId = req.user.userId;
    const {
      name,
      phone,
      cedula,
      birthDate,
      billingRuc,
      password,
      currentPassword,
      deliveryAddress,
      deliveryLatitude,
      deliveryLongitude,
      deliveryFloorApartment,
      deliverySecondaryStreet,
      deliveryReferences,
    } = req.body;

    const existingUser = await prisma.user.findUnique({
      where: { id: userId },
      include: { restaurant: true },
    });

    if (!existingUser) {
      return res.status(404).json({ success: false, message: "Usuario no encontrado" });
    }

    // It says who the person is: only GoEats corrects it, or it would be free for a second account
    if (cedula !== undefined && normalizeIdentification(cedula) !== (existingUser.cedula ?? "")) {
      return res.status(400).json({ success: false, message: "La cédula no se puede cambiar ni quitar. Si tiene un error, escríbenos por Ayuda." });
    }
    const newBirthDate = birthDate === undefined ? null : readBirthDate(birthDate);
    if (newBirthDate === undefined) return res.status(400).json({ success: false, message: BIRTH_DATE_MESSAGE });
    const cleanRuc = normalizeIdentification(billingRuc);
    if (cleanRuc && !isValidRuc(cleanRuc)) {
      return res.status(400).json({ success: false, message: "El RUC no es válido. Son 13 números." });
    }
    if (password) {
      const passwordError = getPasswordError(password);
      if (passwordError) {
        return res.status(400).json({ success: false, message: passwordError });
      }
      // Whoever has the open session must also know the current password
      if (typeof currentPassword !== "string" || !(await bcrypt.compare(currentPassword, existingUser.password))) {
        return res.status(400).json({ success: false, message: "La contraseña actual no es correcta." });
      }
    }

    const dataToUpdate: any = {};
    if (name !== undefined && name.trim() !== "") {
      dataToUpdate.name = name.trim();
    }
    if (phone !== undefined) {
      dataToUpdate.phone = phone ? phone.trim() : null;
    }
    if (birthDate !== undefined) {
      dataToUpdate.birthDate = newBirthDate;
    }
    if (billingRuc !== undefined) {
      dataToUpdate.billingRuc = cleanRuc || null;
    }
    if (password && password.trim() !== "") {
      dataToUpdate.password = await bcrypt.hash(password.trim(), SALT_ROUNDS);
    }
    if (deliveryAddress !== undefined) {
      if (typeof deliveryAddress !== "string" || !deliveryAddress.trim()) {
        return res.status(400).json({ success: false, message: "La dirección de entrega es requerida." });
      }
      dataToUpdate.deliveryAddress = deliveryAddress.trim();
    }
    if (deliveryLatitude !== undefined || deliveryLongitude !== undefined) {
      if (!Number.isFinite(deliveryLatitude) || !Number.isFinite(deliveryLongitude)) {
        return res.status(400).json({ success: false, message: "La ubicación del domicilio no es válida." });
      }
      dataToUpdate.deliveryLatitude = deliveryLatitude;
      dataToUpdate.deliveryLongitude = deliveryLongitude;
    }
    if (deliveryFloorApartment !== undefined) {
      dataToUpdate.deliveryFloorApartment = deliveryFloorApartment?.trim() || null;
    }
    if (deliverySecondaryStreet !== undefined) {
      dataToUpdate.deliverySecondaryStreet = deliverySecondaryStreet?.trim() || null;
    }
    if (deliveryReferences !== undefined) {
      dataToUpdate.deliveryReferences = deliveryReferences?.trim() || null;
    }

    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: dataToUpdate,
      include: { restaurant: true },
    });

    if (canShop(updatedUser.role) && deliveryAddress !== undefined) {
      await saveProfileAddressAsDefault(userId);
    }

    const rawPreferences = (updatedUser as any).preferencesJson;
    let preferences: string[] = [];
    if (rawPreferences) {
      try {
        preferences = JSON.parse(rawPreferences);
      } catch (e) {
        preferences = [];
      }
    }

    // The other sessions close; this one gets a new token
    const newToken = dataToUpdate.password ? await keepOnlyThisDevice(req, updatedUser) : undefined;

    return res.status(200).json({
      success: true,
      token: newToken,
      message: "Perfil actualizado exitosamente",
      user: {
        id: updatedUser.id,
        username: updatedUser.username,
        name: updatedUser.name,
        email: updatedUser.email,
        phone: (updatedUser as any).phone || null,
        cedula: updatedUser.cedula || null,
        passport: updatedUser.passport,
        birthDate: writeBirthDate(updatedUser.birthDate),
        billingRuc: updatedUser.billingRuc,
        role: updatedUser.role,
        walletBalance: updatedUser.walletBalance,
        restaurantId: updatedUser.restaurantId,
        restaurantName: updatedUser.restaurant?.name || null,
        restaurantSlug: updatedUser.restaurant?.slug || null,
        isPlus: updatedUser.isPlus,
        createdAt: updatedUser.createdAt,
        preferences,
        deliveryAddress: updatedUser.deliveryAddress,
        deliveryLatitude: updatedUser.deliveryLatitude,
        deliveryLongitude: updatedUser.deliveryLongitude,
        deliveryFloorApartment: updatedUser.deliveryFloorApartment,
        deliverySecondaryStreet: updatedUser.deliverySecondaryStreet,
        deliveryReferences: updatedUser.deliveryReferences,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function registerCustomer(req: Request, res: Response, next: NextFunction) {
  try {
    const { password, name, phone } = req.body;
    const email = typeof req.body.email === "string" ? req.body.email.trim() : "";
    // The web no longer asks for a user name; whoever still sends one keeps it
    const chosen: string | undefined = req.body.username || undefined;

    const accountError = email ? getAccountError({ username: chosen ?? "cliente", password, name, email, phone }) : "Escribe tu correo electrónico.";
    if (accountError) {
      return res.status(400).json({ success: false, message: accountError });
    }
    // Their first place, so that they see at once which restaurants reach them
    const place = req.body.place ? readAddress(req.body.place) : null;
    if (typeof place === "string" || (place && place.latitude === null)) {
      return res.status(400).json({ success: false, message: typeof place === "string" ? place : "Marca en el mapa dónde te entregamos." });
    }

    const read = readIdentity(req.body);
    if ("error" in read) return res.status(400).json({ success: false, message: read.error });
    if (await findIdentityHolder(read.identity)) return res.status(409).json(IDENTITY_TAKEN);

    if (chosen && (await prisma.user.findUnique({ where: { username: chosen } }))) {
      return res.status(400).json({ success: false, message: "El nombre de usuario ya está en uso." });
    }
    if (await isEmailTaken(email)) {
      return res.status(409).json({ success: false, code: "EMAIL_TAKEN", message: EMAIL_TAKEN });
    }

    const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);

    const user = await prisma.user.create({
      data: {
        username: chosen ?? (await customerUsername(email, read.identity)),
        password: hashedPassword,
        name,
        email,
        phone: phone || null,
        ...read.identity,
        ...(place && { ...deliveryFields(place), addresses: { create: { ...place, isDefault: true } } }),
        role: Role.CUSTOMER,
        walletBalance: 0.0,
        isActive: true, // CLIENTE: Activo inmediatamente sin requerir aprobación
      },
    });

    const { token, refreshToken } = await openSession(req, user);

    if (user.email) {
      NotificationService.notifyCustomerWelcome({ id: user.id, name: user.name, email: user.email })
        .catch((err) => console.warn("[Notification] Error bienvenida cliente:", err));
    }

    return res.status(201).json({
      success: true,
      message: "Cliente registrado exitosamente",
      token,
      refreshToken,
      user: {
        id: user.id,
        username: user.username,
        name: user.name,
        role: user.role,
        cedula: user.cedula,
        passport: user.passport,
        birthDate: writeBirthDate(user.birthDate),
        billingRuc: user.billingRuc,
        phone: user.phone,
        deliveryAddress: user.deliveryAddress,
        deliveryLatitude: user.deliveryLatitude,
        deliveryLongitude: user.deliveryLongitude,
        deliveryFloorApartment: user.deliveryFloorApartment,
        deliverySecondaryStreet: user.deliverySecondaryStreet,
        deliveryReferences: user.deliveryReferences,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function registerDriver(req: Request, res: Response, next: NextFunction) {
  try {
    const { username, password, name, email, phone, vehicleType, vehiclePlate } = req.body;

    if (!username || !password || !name) {
      return res.status(400).json({
        success: false,
        message: "El nombre de usuario, la contraseña y el nombre son requeridos.",
      });
    }

    const accountError = getAccountError({ username, password, name, email, phone });
    if (accountError) {
      return res.status(400).json({ success: false, message: accountError });
    }

    const read = readIdentity(req.body);
    if ("error" in read) return res.status(400).json({ success: false, message: read.error });
    if (await findIdentityHolder(read.identity)) return res.status(409).json(IDENTITY_TAKEN);

    const existingUser = await prisma.user.findUnique({ where: { username } });
    if (existingUser) {
      return res.status(400).json({ success: false, message: "El nombre de usuario ya está en uso." });
    }
    if (await isEmailTaken(email)) {
      return res.status(409).json({ success: false, message: EMAIL_TAKEN });
    }

    const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);

    const user = await prisma.user.create({
      data: {
        username,
        password: hashedPassword,
        name,
        email,
        phone: phone || null,
        vehicleType: vehicleType || "MOTO",
        vehiclePlate: vehiclePlate ? vehiclePlate.toUpperCase().trim() : null,
        ...read.identity,
        role: Role.MOTORIZADO,
        walletBalance: 0.0,
        isActive: false, // REPARTIDOR: Requiere aprobación previa del SuperAdmin
      },
    });

    if (user.email) {
      NotificationService.notifyDriverWelcome({ id: user.id, name: user.name, email: user.email })
        .catch((err) => console.warn("[Notification] Error bienvenida repartidor:", err));
    }

    return res.status(201).json({
      success: true,
      message: "Motorizado registrado exitosamente",
      user: {
        id: user.id,
        username: user.username,
        name: user.name,
        role: user.role,
        cedula: user.cedula,
        passport: user.passport,
        birthDate: writeBirthDate(user.birthDate),
        billingRuc: user.billingRuc,
        phone: user.phone,
        vehicleType: user.vehicleType,
        vehiclePlate: user.vehiclePlate,
        walletBalance: user.walletBalance,
      },
    });
  } catch (error) {
    next(error);
  }
}



export async function resetDatabase(req: any, res: any, next: any) {
  try {
    if (process.env.ALLOW_DATABASE_RESET !== "true") {
      return res.status(403).json({ success: false, message: "El vaciado del sistema está desactivado en este entorno." });
    }

    // La base compartida del equipo nunca se vacía desde el panel, aunque alguien active el permiso.
    if (!isLocalDatabase(env.DATABASE_URL)) {
      return res.status(403).json({ success: false, message: "El vaciado solo se permite con una base local." });
    }

    if (req.body?.confirm !== "VACIAR") {
      return res.status(400).json({ success: false, message: "Debes confirmar escribiendo VACIAR." });
    }

    // Delete transactions in dependency order
    await prisma.$transaction([
      prisma.walletTransaction.deleteMany(),
      prisma.orderItem.deleteMany(),
      prisma.invoiceItem.deleteMany(),
      prisma.invoice.deleteMany(),
      prisma.sale.deleteMany(),
      prisma.expense.deleteMany(),
      prisma.income.deleteMany(),
      prisma.cashSession.deleteMany(),
      prisma.inventoryMovement.deleteMany(),
      prisma.purchaseCredit.deleteMany(),
      prisma.purchaseItem.deleteMany(),
      prisma.purchase.deleteMany(),
      
      // Reset statuses
      prisma.table.updateMany({
        data: { status: "FREE" }
      }),
      prisma.user.updateMany({
        data: { walletBalance: 0.0 }
      })
    ]);

    return res.status(200).json({
      success: true,
      message: "El sistema ha sido vaciado por completo de transacciones y estados."
    });
  } catch (error: any) {
    next(error);
  }
}

export async function getStaff(req: Request, res: Response, next: NextFunction) {
  try {
    const restaurantId = req.restaurantId;
    if (!restaurantId) {
      return res.status(400).json({ success: false, message: "Restaurant context is missing" });
    }
    const staff = await prisma.user.findMany({
      where: {
        restaurantId,
        role: { in: staffFor(req) }
      },
      select: {
        id: true,
        username: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true
      },
      orderBy: { name: "asc" }
    });
    return res.status(200).json({ success: true, staff });
  } catch (error) {
    next(error);
  }
}

export async function updateStaff(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    const restaurantId = req.restaurantId;
    const { name, email, role, password, isActive } = req.body;

    if (isNaN(id) || !restaurantId) {
      return res.status(400).json({ success: false, message: "Invalid ID or restaurant context missing" });
    }

    const staff = await prisma.user.findFirst({
      where: {
        id,
        restaurantId,
        role: { in: staffFor(req) }
      }
    });

    if (!staff) {
      return res.status(404).json({ success: false, message: "Staff member not found" });
    }

    const dataToUpdate: any = {
      name,
      email,
      isActive: isActive !== undefined ? isActive : undefined
    };

    if (role) {
      if (!STAFF.includes(role)) {
        return res.status(400).json({ success: false, message: "Invalid role for staff member" });
      }
      const managerError = await getManagerError(req, role);
      if (managerError) return res.status(managerError.status).json({ success: false, message: managerError.message });
      dataToUpdate.role = role;
    }

    if (email && !isValidEmail(email)) {
      return res.status(400).json({ success: false, message: "El correo no es válido." });
    }

    if (password && password.trim() !== "") {
      const passwordError = getPasswordError(password);
      if (passwordError) {
        return res.status(400).json({ success: false, message: passwordError });
      }
      dataToUpdate.password = await bcrypt.hash(password, SALT_ROUNDS);
    }

    const updated = await prisma.user.update({
      where: { id },
      data: dataToUpdate,
      select: {
        id: true,
        username: true,
        name: true,
        email: true,
        role: true,
        isActive: true
      }
    });

    // Desactivado, con otra clave o con otro rol: su tiempo real se corta y tiene que volver a entrar
    if (updated.isActive === false || dataToUpdate.password || updated.role !== staff.role) {
      disconnectUser(req.app.get("io"), id);
    }

    return res.status(200).json({ success: true, message: "Staff member updated successfully", user: updated });
  } catch (error) {
    next(error);
  }
}

export async function deleteStaff(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    const restaurantId = req.restaurantId;

    if (isNaN(id) || !restaurantId) {
      return res.status(400).json({ success: false, message: "Invalid ID or restaurant context missing" });
    }

    const staff = await prisma.user.findFirst({
      where: {
        id,
        restaurantId,
        role: { in: staffFor(req) }
      }
    });

    if (!staff) {
      return res.status(404).json({ success: false, message: "Staff member not found" });
    }

    // Someone who already worked keeps their name on orders, dishes and cash: they are deactivated
    const [orders, dishes, sessions, expenses, incomes, purchases] = await Promise.all([
      prisma.order.count({ where: { mozoId: id } }),
      prisma.orderItem.count({ where: { preparedById: id } }),
      prisma.cashSession.count({ where: { userId: id } }),
      prisma.expense.count({ where: { userId: id } }),
      prisma.income.count({ where: { userId: id } }),
      prisma.purchase.count({ where: { userId: id } }),
    ]);
    if (orders + dishes + sessions + expenses + incomes + purchases > 0) {
      await prisma.$transaction([
        prisma.user.update({ where: { id }, data: { isActive: false } }),
        prisma.cashRegister.updateMany({ where: { assignedUserId: id }, data: { assignedUserId: null } }),
      ]);
      disconnectUser(req.app.get("io"), id);
      return res.status(200).json({
        success: true,
        deactivated: true,
        message: "Se desactivó la cuenta. Su historial de pedidos y caja se conserva.",
      });
    }

    await prisma.$transaction([
      prisma.cashRegister.updateMany({ where: { assignedUserId: id }, data: { assignedUserId: null } }),
      prisma.user.delete({ where: { id } }),
    ]);
    disconnectUser(req.app.get("io"), id);

    return res.status(200).json({ success: true, message: "Se eliminó la cuenta." });
  } catch (error) {
    next(error);
  }
}

export async function socialLogin(req: Request, res: Response, next: NextFunction) {
  try {
    const { provider, idToken, credential, accessToken, token: socialToken } = req.body;
    const finalProvider = (provider || "").toLowerCase();

    // 1. Principio de seguridad estricta: Requerir OBLIGATORIAMENTE token criptográfico del proveedor
    let profile: { email: string; name: string; avatar?: string; provider: "google" | "facebook" };

    if (finalProvider === "google") {
      const token = idToken || credential || socialToken;
      if (!token) {
        return res.status(401).json({
          success: false,
          message: "Acceso no autorizado: Se requiere un Google ID Token válido y firmado para verificar tu identidad.",
        });
      }
      profile = await verifyGoogleToken(token);
    } else if (finalProvider === "facebook") {
      const token = accessToken || socialToken;
      if (!token) {
        return res.status(401).json({
          success: false,
          message: "Acceso no autorizado: Se requiere un User Access Token de Facebook emitido por Meta para verificar tu identidad.",
        });
      }
      profile = await verifyFacebookToken(token);
    } else {
      return res.status(400).json({
        success: false,
        message: "Proveedor no soportado. Debe ser 'google' o 'facebook'.",
      });
    }

    // 2. Extraer datos exclusivamente del perfil certificado por el proveedor oficial (evita spoofing)
    const { email, name, avatar } = profile;

    // 3. Protección contra secuestro de cuentas privilegiadas (Account Takeover Prevention)
    // Si ya existe una cuenta con este correo pero con rol administrativo o empleado,
    // bloquear el acceso social y exigir credenciales directas.
    let user = await prisma.user.findFirst({
      where: { email },
      include: { restaurant: true },
    });

    if (user && !user.isActive) {
      return res.status(403).json({ success: false, message: "Tu cuenta se encuentra suspendida. Comunícate con GoEats." });
    }

    if (user && user.role !== Role.CUSTOMER) {
      return res.status(403).json({
        success: false,
        message: "Las cuentas de trabajo entran con usuario y contraseña. Si no la recuerdas o nunca la creaste, usa «¿Olvidaste tu contraseña?».",
      });
    }

    let isNewUser = false;
    if (!user) {
      // Google and Facebook only prove the e-mail: without an ID there is no account
      if (!req.body.cedula && !req.body.passport) {
        return res.status(409).json({ success: false, code: "IDENTITY_NEEDED", message: "Falta un paso: escribe tu cédula o tu pasaporte.", name });
      }
      const read = readIdentity(req.body);
      if ("error" in read) return res.status(400).json({ success: false, message: read.error });
      if (await findIdentityHolder(read.identity)) return res.status(409).json(IDENTITY_TAKEN);
      isNewUser = true;

      // Generar contraseña criptográfica aleatoria segura (evita contraseñas predecibles)
      const randomSecret = crypto.randomBytes(32).toString("hex");
      const securePassword = await bcrypt.hash(randomSecret, SALT_ROUNDS);

      user = await prisma.user.create({
        data: {
          username: await customerUsername(email, read.identity),
          password: securePassword,
          name: name || email.split("@")[0],
          email,
          ...read.identity,
          role: Role.CUSTOMER,
          walletBalance: 0.0,
        },
        include: { restaurant: true },
      });
    }

    if (isNewUser && user.email) {
      NotificationService.notifyCustomerWelcome({ id: user.id, name: user.name, email: user.email }).catch(() => {});
    }

    const { token, refreshToken } = await openSession(req, user);

    const rawPreferences = (user as any).preferencesJson;
    let preferences: string[] = [];
    if (rawPreferences) {
      try {
        preferences = JSON.parse(rawPreferences);
      } catch (e) {
        preferences = [];
      }
    }

    return res.status(200).json({
      success: true,
      isNewUser,
      token,
      refreshToken,
      user: {
        id: user.id,
        username: user.username,
        name: user.name,
        email: user.email,
        role: user.role,
        cedula: user.cedula || null,
        passport: user.passport,
        birthDate: writeBirthDate(user.birthDate),
        billingRuc: user.billingRuc,
        walletBalance: user.walletBalance,
        isPlus: user.isPlus,
        avatar: avatar || null,
        provider: finalProvider,
        preferences,
        phone: user.phone,
        deliveryAddress: user.deliveryAddress,
        deliveryLatitude: user.deliveryLatitude,
        deliveryLongitude: user.deliveryLongitude,
        deliveryFloorApartment: user.deliveryFloorApartment,
        deliverySecondaryStreet: user.deliverySecondaryStreet,
        deliveryReferences: user.deliveryReferences,
      },
    });
  } catch (error: any) {
    console.error("Fallo de seguridad en autenticación social:", error.message);
    return res.status(401).json({
      success: false,
      message: error.message || "Error al verificar credenciales con el proveedor.",
    });
  }
}

// Preferencias: una lista corta de categorias (ids de texto), nada mas
const MAX_PREFERENCES = 30;
const MAX_PREFERENCE_LENGTH = 60;

export async function savePreferences(req: Request, res: Response, next: NextFunction) {
  try {
    const { preferences } = req.body;
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ success: false, message: "No autorizado" });
    }

    const valid =
      Array.isArray(preferences) &&
      preferences.length <= MAX_PREFERENCES &&
      preferences.every((p) => typeof p === "string" && p.trim().length > 0 && p.length <= MAX_PREFERENCE_LENGTH);
    if (!valid) {
      return res.status(400).json({ success: false, message: "Las preferencias no son válidas." });
    }
    const clean = Array.from(new Set((preferences as string[]).map((p) => p.trim())));

    await prisma.user.update({
      where: { id: userId },
      data: { preferencesJson: JSON.stringify(clean) },
    });

    return res.status(200).json({
      success: true,
      message: "Preferencias gastronómicas guardadas exitosamente",
      preferences: clean,
    });
  } catch (error) {
    next(error);
  }
}

export async function deleteMyAccount(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = (req as any).user?.userId;
    if (!userId) {
      return res.status(401).json({ success: false, message: "No autorizado" });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, username: true, role: true, restaurantId: true },
    });

    if (!user) {
      return res.status(404).json({ success: false, message: "Usuario no encontrado" });
    }

    // A17: a restaurant can't be left open without an owner
    if (user.role === Role.RESTAURANT_OWNER && user.restaurantId) {
      const otherOwners = await prisma.user.count({
        where: { restaurantId: user.restaurantId, role: Role.RESTAURANT_OWNER, isActive: true, id: { not: user.id } },
      });
      if (otherOwners === 0) {
        return res.status(409).json({
          success: false,
          message: "Tu local quedaría sin dueño. Pide al administrador de GoEats que lo dé de baja o lo pase a otra persona.",
        });
      }
    }

    // Proteger cuenta SUPER_ADMIN para evitar dejar el sistema sin administrador
    if (user.role === Role.SUPER_ADMIN) {
      const superAdminCount = await prisma.user.count({ where: { role: Role.SUPER_ADMIN } });
      if (superAdminCount <= 1) {
        return res.status(403).json({
          success: false,
          message: "No puedes eliminar la única cuenta de Super Administrador del sistema.",
        });
      }
    }

    const result = await safeDeleteUser(userId);
    if (!result.success) {
      if (result.blocked) return res.status(409).json({ success: false, message: result.error });
      return res.status(500).json({ success: false, message: result.error || "Error al eliminar la cuenta" });
    }

    return res.status(200).json({
      success: true,
      message: "Tu cuenta ha sido eliminada permanentemente.",
    });
  } catch (error) {
    next(error);
  }
}

// Cerrar sesion: el token deja de servir aunque alguien lo haya copiado
export async function logout(req: Request, res: Response, next: NextFunction) {
  const token = req.headers.authorization?.split(" ")[1];
  if (token) revokeToken(token);
  try {
    const { userId, deviceId } = req.user!;
    if (deviceId) await closeDevices(req.app.get("io"), { userId, id: deviceId });
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
}

// The app stays signed in: it changes its key for a new one, without asking for the password
export async function refresh(req: Request, res: Response, next: NextFunction) {
  try {
    const session = await refreshSession(req.app.get("io"), req.body?.refreshToken);
    if (!session) return res.status(401).json({ success: false, message: "Tu sesión terminó. Vuelve a entrar." });
    return res.status(200).json({ success: true, ...session });
  } catch (error) {
    next(error);
  }
}
