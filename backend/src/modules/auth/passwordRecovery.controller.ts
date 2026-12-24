import { Request, Response, NextFunction } from "express";
import bcrypt from "bcrypt";
import { randomUUID } from "crypto";
import { prisma } from "../../config/database";
import { env } from "../../config/env";
import { disconnectUser } from "../../config/realtime";
import { AttemptLimiter } from "../../utils/rateLimit";
import { getPasswordError, hasRealEmail } from "../../utils/validation";
import { closeDevices } from "../devices/devices.service";
import { NotificationService } from "../notifications/notification.service";
import { NotificationEvent } from "../notifications/notification.types";
import { clearLoginAttempts, SALT_ROUNDS } from "./auth.controller";
import { createResetToken, getResetUserId, getWebBase, isResetTokenFor, RESET_MINUTES } from "./passwordReset";

const MAX_ACCOUNTS_PER_EMAIL = 5;
// Nobody can fill someone else's inbox by asking again and again
const emailsPerAccount = new AttemptLimiter(3, 60 * 60 * 1000);

const BAD_LINK = "El enlace venció o ya se usó. Pide uno nuevo.";

async function sendResetLinks(account: string, webBase: string) {
  const users = await prisma.user.findMany({
    where: { isActive: true, OR: [{ username: account }, { email: account }] },
    select: { id: true, username: true, name: true, email: true, password: true },
    orderBy: { id: "asc" },
    take: MAX_ACCOUNTS_PER_EMAIL,
  });

  for (const user of users) {
    if (!hasRealEmail(user.email)) continue;
    const key = String(user.id);
    if (emailsPerAccount.retryAfter(key) > 0) continue;
    emailsPerAccount.hit(key);

    // After "#" the link never reaches the web server nor its logs
    const resetUrl = `${webBase}/nueva-contrasena#${createResetToken(user, env.JWT_SECRET)}`;
    await NotificationService.dispatch({
      recipient: { email: user.email, name: user.name, userId: user.id },
      event: NotificationEvent.CUSTOMER_PASSWORD_RESET,
      eventId: `password_reset_${user.id}_${randomUUID()}`,
      data: { name: user.name, username: user.username, minutes: RESET_MINUTES },
      secretData: { resetUrl },
    });
  }
}

export async function forgotPassword(req: Request, res: Response, next: NextFunction) {
  try {
    const { account } = req.body;
    if (typeof account !== "string" || !account.trim() || account.length > 191) {
      return res.status(400).json({ success: false, message: "Escribe tu usuario o tu correo." });
    }

    // Same answer for everyone: it says nothing about whether the account exists
    const webBase = getWebBase(process.env, req.get("origin"));
    if (!webBase || !NotificationService.isEmailReady()) {
      return res.status(503).json({
        success: false,
        message: "Todavía no podemos enviar correos. Escríbenos por Soporte para ayudarte a entrar.",
      });
    }

    // Not awaited: the time it takes would tell which accounts exist
    sendResetLinks(account.trim(), webBase).catch((error) =>
      console.error("[Auth] No se pudo enviar el enlace de recuperación:", error?.message || error)
    );
    return res.status(200).json({ success: true, minutes: RESET_MINUTES });
  } catch (error) {
    next(error);
  }
}

async function findUserByLink(token: unknown) {
  const id = getResetUserId(token);
  if (id === null) return null;
  const user = await prisma.user.findUnique({
    where: { id },
    select: { id: true, username: true, email: true, password: true, isActive: true },
  });
  return user?.isActive && isResetTokenFor(token, user, env.JWT_SECRET) ? user : null;
}

export async function checkResetLink(req: Request, res: Response, next: NextFunction) {
  try {
    const user = await findUserByLink(req.body.token);
    if (!user) return res.status(400).json({ success: false, message: BAD_LINK });
    return res.status(200).json({ success: true, username: user.username });
  } catch (error) {
    next(error);
  }
}

export async function resetPassword(req: Request, res: Response, next: NextFunction) {
  try {
    const { token, password } = req.body;
    const user = await findUserByLink(token);
    if (!user) return res.status(400).json({ success: false, message: BAD_LINK });

    const passwordError = getPasswordError(password);
    if (passwordError) return res.status(400).json({ success: false, message: passwordError });

    // Only if the password is still the one the link was made for: the same link used twice at once counts once
    const { count } = await prisma.user.updateMany({
      where: { id: user.id, isActive: true, password: user.password },
      data: { password: await bcrypt.hash(password, SALT_ROUNDS) },
    });
    if (count === 0) return res.status(400).json({ success: false, message: BAD_LINK });

    // Sessions opened with the old password stop working by themselves; the live connection is cut here
    disconnectUser(req.app.get("io"), user.id);
    await closeDevices(req.app.get("io"), { userId: user.id });
    clearLoginAttempts(req.ip || "unknown", user.username);
    return res.status(200).json({ success: true, username: user.username });
  } catch (error) {
    next(error);
  }
}
