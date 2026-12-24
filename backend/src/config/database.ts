import { Prisma, PrismaClient } from "@prisma/client";
import { env } from "./env";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasources: {
      db: {
        url: env.DATABASE_URL,
      },
    },
    // Internal to the kitchen tickets: it never travels in an order sent to a screen or a customer
    omit: { order: { kitchenToldJson: true } },
    log: process.env.NODE_ENV === "development" ? ["query", "error", "warn"] : ["error"],
  } as Prisma.PrismaClientOptions);

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
