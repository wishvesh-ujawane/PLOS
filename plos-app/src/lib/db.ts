import { env } from "@/lib/env";
import type { PrismaClient } from "@/generated/prisma/client";
import { createPrismaClient } from "@/lib/prisma-client";

declare global {
  var __prisma: PrismaClient | undefined;
}

/** One client per server instance, kept on a global so dev reloads reuse it (ARCHITECTURE §6.1). */
export const prisma =
  global.__prisma ??
  createPrismaClient(
    env.DATABASE_URL,
    env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  );

if (env.NODE_ENV !== "production") {
  global.__prisma = prisma;
}
