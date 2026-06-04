import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";

/**
 * DEV-ONLY login endpoint. Bypasses email magic links entirely.
 *
 * POST /api/dev/login { email }  → upserts a User, creates a Session row,
 * sets the auth cookie, returns 200.
 *
 * Guarded by NODE_ENV: returns 404 in production. Do NOT enable in prod.
 */

const schema = z.object({ email: z.string().email() });

const SESSION_DAYS = 30;

function shouldUseSecureCookies(): boolean {
  // Match NextAuth v5's logic: secure cookie name when AUTH_URL/NEXTAUTH_URL is https.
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
    return fail(400, "invalid_email", parsed.error.issues[0]?.message ?? "Invalid email");
  }
  const { email } = parsed.data;

  let user;
  let sessionToken: string;
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  try {
    user = await prisma.user.upsert({
      where: { email },
      create: { email, emailVerified: new Date() },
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
