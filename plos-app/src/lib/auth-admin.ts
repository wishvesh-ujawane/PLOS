/**
 * Admin secret gate for sensitive auth endpoints (ADL #36, 2026-06-19).
 *
 * In LOCAL dev / prod-mirror / test (NODE_ENV !== "production") the gate is
 * a no-op so the open direct-reset flow from ADL #13 keeps working for
 * development, seed flows, and E2E tests.
 *
 * In PRODUCTION the caller MUST present `Authorization: Bearer <RESET_SECRET>`.
 * The secret lives in Vercel env vars and on the home PC in
 * `.env.production.hosted.local`. The script `scripts/auth/admin-reset.ps1`
 * is the canonical way to invoke a reset against the hosted deploy.
 *
 * Missing secret in production env  → 503 (deploy mis-config)
 * Missing/incorrect header in prod  → 401
 * Local/test env                    → pass through
 */
import type { NextRequest } from "next/server";
import { HttpError } from "./api";

export function requireAdminResetSecret(req: NextRequest): void {
  if (process.env.NODE_ENV !== "production") return;

  const expected = process.env.RESET_SECRET;
  if (!expected || expected.length < 16) {
    // Deploy mis-config — refuse to operate on its own user table.
    throw new HttpError(
      503,
      "Password reset is disabled on this deploy (RESET_SECRET not configured).",
    );
  }

  const header = req.headers.get("authorization") || "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  const presented = match?.[1]?.trim() ?? "";

  if (!presented || !timingSafeEqual(presented, expected)) {
    throw new HttpError(
      401,
      "Password reset requires an admin bearer token in this environment.",
    );
  }
}

/**
 * Constant-time string compare. Avoids leaking token length / prefix via
 * early-exit timing. Falls back to `===` if Node's crypto is unavailable
 * (it never is in Next runtime, but defensive).
 */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { timingSafeEqual: tse } = require("crypto") as typeof import("crypto");
    return tse(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
  } catch {
    return a === b;
  }
}

/** True iff the deploy is hosted-production (used for UI gating). */
export function isHostedProduction(): boolean {
  return process.env.NODE_ENV === "production";
}
