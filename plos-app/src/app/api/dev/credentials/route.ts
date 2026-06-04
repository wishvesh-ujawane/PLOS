import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";

/**
 * DEV-ONLY username/password login. Hardcoded credentials for fast local testing.
 *
 * POST /api/dev/credentials { username, password }
 *   → if username === "test" && password === "test123":
 *     upserts user test@plos.dev, creates Session row, sets auth cookie, 200.
 *   → otherwise 401.
 *
 * Returns 404 in production. Do NOT enable in prod.
 */

const schema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

const SESSION_DAYS = 30;
const DEV_USERNAME = "test";
const DEV_PASSWORD = "test123";
const DEV_EMAIL = "test@plos.dev";

function shouldUseSecureCookies(): boolean {
  const url = process.env.AUTH_URL ?? process.env.NEXTAUTH_URL ?? "";
  return url.startsWith("https://");
}

function cookieName(secure: boolean) {
  return secure ? "__Secure-authjs.session-token" : "authjs.session-token";
}

function fail(status: number, code: string, message: string) {
  return NextResponse.json({ ok: false, code, message }, { status });
}

export async function POST(req: NextRequest) {
  if (process.env.NODE_ENV === "production") {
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
  let sessionToken: string;
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  try {
    user = await prisma.user.upsert({
      where: { email: DEV_EMAIL },
      create: { email: DEV_EMAIL, name: DEV_USERNAME, emailVerified: new Date() },
      update: { emailVerified: new Date() },
    });
    sessionToken = randomBytes(32).toString("hex");
    await prisma.session.create({
      data: { sessionToken, userId: user.id, expires },
    });
  } catch (err) {
    return fail(500, "db_error", `Database error: ${(err as Error).message}`);
  }

  const res = NextResponse.json({ ok: true, userId: user.id });
  const secure = shouldUseSecureCookies();
  res.cookies.set(cookieName(secure), sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    expires,
  });
  return res;
}
