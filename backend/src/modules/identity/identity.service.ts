import { Prisma, Role, User } from "@prisma/client";
import { prisma } from "../../config/database";
import { canShop } from "../../utils/shoppers";
import { hasIdentity, Identity, identityKey } from "../../utils/identity";

export const IDENTITY_GRACE_DAYS = 15;
export const IDENTITY_TAKEN = {
  success: false,
  code: "IDENTITY_TAKEN",
  message: "Ya existe una cuenta con esta identificación. Inicia sesión o recupera tu contraseña.",
};
type Db = Prisma.TransactionClient;

// Accounts from before may keep the RUC of the person, which starts with their ID.
// A suspended account keeps its ID taken: nobody comes back with a new one
export const findIdentityHolder = (identity: Identity, exceptUserId?: number, db: Db = prisma) =>
  db.user.findFirst({
    where: {
      ...(identity.passport ? { passport: identity.passport } : { cedula: { startsWith: identity.cedula ?? "-" } }),
      ...(exceptUserId ? { NOT: { id: exceptUserId } } : {}),
    },
    select: { id: true, username: true, name: true, role: true },
  });

export const needsIdentity = (user: Identity & { role: Role }) => canShop(user.role) && !hasIdentity(user);
// While GoEats reviews a repeated ID, the person keeps working
export const isIdentityOverdue = (user: Identity & { role: Role; identityDueAt: Date | null; identityIssue: string | null }) =>
  needsIdentity(user) && !user.identityIssue && !!user.identityDueAt && user.identityDueAt.getTime() < Date.now();

// The days start the first time the person comes in after this rule
export async function startIdentityClock(user: Pick<User, "id" | "role" | "cedula" | "passport" | "identityDueAt">) {
  if (!needsIdentity(user) || user.identityDueAt) return user.identityDueAt;
  const identityDueAt = new Date(Date.now() + IDENTITY_GRACE_DAYS * 24 * 60 * 60 * 1000);
  await prisma.user.updateMany({ where: { id: user.id, identityDueAt: null }, data: { identityDueAt } });
  return identityDueAt;
}

// Older accounts registered with a RUC: it stays for the invoices
export const identityData = (user: Pick<User, "cedula" | "billingRuc">, identity: Identity) => ({
  ...identity,
  identityDueAt: null,
  identityIssue: null,
  ...(user.cedula?.length === 13 && !user.billingRuc ? { billingRuc: user.cedula } : {}),
});

export const logIdentity = (db: Db, change: { userId: number; byUserId: number; before: Identity; after: Identity | null; reason?: string }) =>
  db.identityChange.create({
    data: { userId: change.userId, byUserId: change.byUserId, before: identityKey(change.before), after: change.after && identityKey(change.after), reason: change.reason?.slice(0, 300) || null },
  });

// The customer who asked to open a restaurant becomes its owner when it is approved, with the same account
export async function promoteApplicant(restaurantId: number): Promise<{ userId?: number; error?: string }> {
  const restaurant = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { applicantId: true } });
  const userId = restaurant?.applicantId;
  if (!userId) return {};
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.user.updateMany({
      where: { id: userId, role: Role.CUSTOMER, isActive: true },
      data: { role: Role.RESTAURANT_OWNER, restaurantId, requestedRole: null, requestNote: null },
    });
    if (count === 0) return { error: "Quien pidió este local ya trabaja con otra función en GoEats o su cuenta está cerrada." };
    await tx.restaurant.update({ where: { id: restaurantId }, data: { applicantId: null } });
    return { userId };
  });
}
