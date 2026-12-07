import { env } from "@/lib/env";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { createSessionCookie } from "@/lib/auth-cookie";

/**
 * DEV-ONLY username/password login. Hardcoded credentials for fast local testing.
 *
 * POST /api/dev/credentials { username, password }
 *   → if username === "test" && password === "test123":
 *     upserts user test@plos.dev, creates Session row, sets auth cookie, 200.
 *   → otherwise 401.
 *
 * Returns 404 in production. Do NOT enable in prod.
 *
 * The session cookie is written via `createSessionCookie` so the name matches
 * the one pinned in NextAuth (`SESSION_COOKIE_NAME` in `@/lib/auth-cookie`).
 */

const schema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

const DEV_USERNAME = "test";
const DEV_PASSWORD = "test123";
const DEV_EMAIL = "test@plos.dev";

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
    return fail(400, "invalid_payload", parsed.error.issues[0]?.message ?? "Invalid payload");
  }
  const { username, password } = parsed.data;

  if (username !== DEV_USERNAME || password !== DEV_PASSWORD) {
    return fail(401, "invalid_credentials", "Wrong username or password");
  }

  let user;
  try {
    user = await prisma.user.upsert({
      where: { email: DEV_EMAIL },
      create: { email: DEV_EMAIL, name: DEV_USERNAME, emailVerified: new Date() },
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
