import { randomUUID } from "crypto";
import { prisma } from "../../config/database";
import { COUNTRIES, identityKey, isPassportNumber, normalizePassport, type Identity } from "../../utils/identity";
import { isValidCedula, normalizeIdentification } from "../../utils/validation";

const MAX_ACCOUNTS = 10;

// What a person types to enter: their user name, their e-mail, their cédula or their passport.
// Two accounts can answer to the same text (staff who share an e-mail): the password says which one.
// The user name goes first, and a closed account last
export async function findAccounts(typed: string) {
  const text = typed.trim();
  if (!text) return [];
  const digits = /^[\d\s.-]+$/.test(text) ? normalizeIdentification(text) : "";
  const passport = normalizePassport(text);
  const users = await prisma.user.findMany({
    where: {
      OR: [
        { username: text },
        { email: text },
        ...(isValidCedula(digits) ? [{ cedula: digits }] : []),
        // The country is not asked when entering
        ...(isPassportNumber(passport) ? [{ passport: { in: COUNTRIES.map((country) => `${country}:${passport}`) } }] : []),
      ],
    },
    include: { restaurant: { include: { parent: { select: { isActive: true, status: true } } } } },
    orderBy: { id: "asc" },
    take: MAX_ACCOUNTS,
  });
  const rank = (user: (typeof users)[number]) => (user.username.toLowerCase() === text.toLowerCase() ? 0 : 1) + (user.isActive ? 0 : 2);
  return users.sort((a, b) => rank(a) - rank(b));
}

// The customer does not invent a user name: it is their e-mail, or their ID if someone already took it
export async function customerUsername(email: string, identity: Identity) {
  for (const name of [email, identityKey(identity)]) {
    if (name && !(await prisma.user.findUnique({ where: { username: name }, select: { id: true } }))) return name;
  }
  return `cliente_${randomUUID()}`;
}
