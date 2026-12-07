import { env } from "@/lib/env";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { createSessionCookie } from "@/lib/auth-cookie";

/**
 * DEV-ONLY login endpoint. Bypasses email magic links entirely.
 *
 * POST /api/dev/login { email }  → upserts a User, creates a Session row,
 * sets the auth cookie, returns 200.
 *
 * Guarded by NODE_ENV: returns 404 in production. Do NOT enable in prod.
 *
 * The session cookie is written via `createSessionCookie` so the name matches
 * the one pinned in NextAuth (`SESSION_COOKIE_NAME` in `@/lib/auth-cookie`).
 */

const schema = z.object({ email: z.string().email() });

function fail(status: number, code: string, message: string) {
  return NextResponse.json({ ok: false, code, message }, { status });
}

export async function POST(req: NextRequest) {
  if (env.NODE_ENV === "production") {
    return fail(404, "not_found", "Endpoint disabled in production");
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail(400, "invalid_json", "Request body must be valid JSON");
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return fail(400, "invalid_email", parsed.error.issues[0]?.message ?? "Invalid email");
  }
  const { email } = parsed.data;

  let user;
  try {
    user = await prisma.user.upsert({
      where: { email },
      create: { email, emailVerified: new Date() },
      update: { emailVerified: new Date() },
    });
  } catch (err) {
    return fail(500, "db_error", `Database error: ${(err as Error).message}`);
  }

  const res = NextResponse.json({ ok: true, userId: user.id });
  try {
    await createSessionCookie(req, res, user.id);
  } catch (err) {
    return fail(500, "db_error", `Could not create session: ${(err as Error).message}`);
  }
  return res;
}
