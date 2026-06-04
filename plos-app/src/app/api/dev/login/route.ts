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

function useSecureCookies(): boolean {
  // Match NextAuth v5's logic: secure cookie name when AUTH_URL/NEXTAUTH_URL is https.
  const url = process.env.AUTH_URL ?? process.env.NEXTAUTH_URL ?? "";
  return url.startsWith("https://");
}

function cookieName(secure: boolean) {
  return secure ? "__Secure-authjs.session-token" : "authjs.session-token";
}

export async function POST(req: NextRequest) {
  if (process.env.NODE_ENV === "production") {
    return new NextResponse("Not found", { status: 404 });
  }

  let email: string;
  try {
    const body = await req.json();
    ({ email } = schema.parse(body));
  } catch {
    return NextResponse.json({ error: "Invalid email" }, { status: 400 });
  }

  // Upsert user (mark verified so it behaves like a real magic-link user).
  const user = await prisma.user.upsert({
    where: { email },
    create: { email, emailVerified: new Date() },
    update: { emailVerified: new Date() },
  });

  const sessionToken = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);

  await prisma.session.create({
    data: { sessionToken, userId: user.id, expires },
  });

  const res = NextResponse.json({ ok: true, userId: user.id });
  const secure = useSecureCookies();
  res.cookies.set(cookieName(secure), sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    expires,
  });
  return res;
}
