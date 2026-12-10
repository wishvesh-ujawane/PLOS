/**
 * Global setup — runs ONCE before any spec.
 *
 * Responsibilities:
 *   1. Verify DATABASE_URL points at the local test DB (safety check).
 *   2. Run `prisma migrate reset` so every run starts from the real migrations
 *      (baseline + RLS, DATABASE §17.1) on an empty database.
 *   3. Insert / re-create the canonical E2E user.
 *
 * Individual specs use helpers in e2e/helpers/db.ts to wipe + reseed
 * BETWEEN tests so they remain independent.
 */
import { execSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { toDbDate, todayIst } from "@/lib/dates";
import { createPrismaClient } from "@/lib/prisma-client";
import { ensureDefaultPillars } from "@/server/pillars/defaults";
import bcrypt from "bcryptjs";
import { BASE_URL, STATE_FILE } from "./helpers/paths";

const E2E_EMAIL = process.env.E2E_TEST_EMAIL ?? "plos-e2e@test.local";
const E2E_PASSWORD = process.env.E2E_TEST_PASSWORD ?? "e2e-test-password-123";

export default async function globalSetup() {
  const url = process.env.DATABASE_URL ?? "";

  // SAFETY: refuse to run against anything that isn't localhost/plos_test
  if (!/^postgres(ql)?:\/\/[^/]+@(localhost|127\.0\.0\.1):/i.test(url)) {
    throw new Error(`[E2E setup] DATABASE_URL must point at localhost. Got: ${url}`);
  }
  if (!/\/plos_test(\b|$|\?)/i.test(url)) {
    throw new Error(`[E2E setup] DATABASE_URL must end in /plos_test. Got: ${url}`);
  }
  if (/supabase\.co/i.test(url)) {
    throw new Error(`[E2E setup] DATABASE_URL must not reference supabase.co`);
  }

  // Drop everything and apply the migrations (DATABASE_URL comes from the npm script's dotenv).
  execSync("npx prisma migrate reset --force", {
    stdio: "inherit",
  });

  const prisma = createPrismaClient(url);
  try {
    const passwordHash = await bcrypt.hash(E2E_PASSWORD, 12);
    const user = await prisma.user.upsert({
      where: { email: E2E_EMAIL },
      // Already onboarded: only the J1 spec opens the first-run wizard (FR-ONB-01).
      update: { passwordHash, onboardedAt: new Date() },
      create: {
        email: E2E_EMAIL,
        firstName: "E2E",
        lastName: "User",
        passwordHash,
        onboardedAt: new Date(),
      },
    });
    // Sign-up creates the 8 pillars; this user is created directly, so add them here.
    await ensureDefaultPillars(prisma, user.id);
    // Today counts as planned, so the home page doesn't open "Plan your day" (FR-PLN-10).
    await prisma.dailyEntry.create({
      data: { userId: user.id, date: toDbDate(todayIst()), dayStartedAt: new Date() },
    });

    // One shared session for every spec, created directly in the test database
    // (same format as the session module: only the token's SHA-256 is stored).
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await prisma.session.create({
      data: {
        userId: user.id,
        tokenHash: createHash("sha256").update(token).digest("hex"),
        expiresAt,
      },
    });
    mkdirSync(path.dirname(STATE_FILE), { recursive: true });
    writeFileSync(
      STATE_FILE,
      JSON.stringify({
        cookies: [
          {
            name: "plos_session",
            value: token,
            domain: new URL(BASE_URL).hostname,
            path: "/",
            expires: Math.floor(expiresAt.getTime() / 1000),
            httpOnly: true,
            secure: false,
            sameSite: "Lax",
          },
        ],
        origins: [],
      }),
    );
    console.log(`[E2E setup] Seeded user ${E2E_EMAIL}`);
  } finally {
    await prisma.$disconnect();
  }
}
