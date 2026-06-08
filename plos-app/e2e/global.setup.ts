/**
 * Global setup — runs ONCE before any spec.
 *
 * Responsibilities:
 *   1. Verify DATABASE_URL points at the local test DB (safety check).
 *   2. Run `prisma db push --force-reset` to give every run a clean schema.
 *   3. Insert / re-create the canonical E2E user.
 *
 * Individual specs use helpers in e2e/helpers/db.ts to wipe + reseed
 * BETWEEN tests so they remain independent.
 */
import { execSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const E2E_EMAIL = process.env.E2E_TEST_EMAIL ?? "plos-e2e@test.local";
const E2E_PASSWORD = process.env.E2E_TEST_PASSWORD ?? "e2e-test-password-123";
const E2E_NAME = process.env.E2E_TEST_NAME ?? "E2E Test User";

export default async function globalSetup() {
  const url = process.env.DATABASE_URL ?? "";

  // SAFETY: refuse to run against anything that isn't localhost/plos_test
  if (!/^postgres(ql)?:\/\/[^/]+@(localhost|127\.0\.0\.1):/i.test(url)) {
    throw new Error(
      `[E2E setup] DATABASE_URL must point at localhost. Got: ${url}`,
    );
  }
  if (!/\/plos_test(\b|$|\?)/i.test(url)) {
    throw new Error(
      `[E2E setup] DATABASE_URL must end in /plos_test. Got: ${url}`,
    );
  }
  if (/supabase\.co/i.test(url)) {
    throw new Error(`[E2E setup] DATABASE_URL must not reference supabase.co`);
  }

  // Bring schema to current Prisma schema (force-reset wipes any leftover data)
  // Already wrapped in dotenv via npm script, so DATABASE_URL is in env.
  execSync("npx prisma db push --force-reset --skip-generate --accept-data-loss", {
    stdio: "inherit",
  });

  const prisma = new PrismaClient();
  try {
    const passwordHash = await bcrypt.hash(E2E_PASSWORD, 10);
    await prisma.user.upsert({
      where: { email: E2E_EMAIL },
      update: { passwordHash, name: E2E_NAME, emailVerified: new Date() },
      create: {
        email: E2E_EMAIL,
        firstName: "E2E",
        lastName: "User",
        name: E2E_NAME,
        passwordHash,
        emailVerified: new Date(),
      },
    });
    // eslint-disable-next-line no-console
    console.log(`[E2E setup] Seeded user ${E2E_EMAIL}`);
  } finally {
    await prisma.$disconnect();
  }
}
