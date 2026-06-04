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

function cookieName() {
  // NextAuth v5 cookie names. `__Secure-` prefix is added on https.
  return process.env.NODE_ENV === "production"
    ? "__Secure-authjs.session-token"
    : "authjs.session-token";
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
  res.cookies.set(cookieName(), sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires,
  });
  return res;
}
