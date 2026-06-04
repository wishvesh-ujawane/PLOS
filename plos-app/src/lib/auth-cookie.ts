import { randomBytes } from "node:crypto";
import type { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

const SESSION_DAYS = 30;

function shouldUseSecureCookies(): boolean {
  const url = process.env.AUTH_URL ?? process.env.NEXTAUTH_URL ?? "";
  return url.startsWith("https://");
}

function cookieName(secure: boolean) {
  return secure ? "__Secure-authjs.session-token" : "authjs.session-token";
}

/**
 * Create a DB Session row for the given user and attach the auth cookie
 * to the response. Mirrors what NextAuth's PrismaAdapter does internally.
 */
export async function createSessionCookie(
  res: NextResponse,
  userId: string,
): Promise<void> {
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  const sessionToken = randomBytes(32).toString("hex");
  await prisma.session.create({
    data: { sessionToken, userId, expires },
  });
  const secure = shouldUseSecureCookies();
  res.cookies.set(cookieName(secure), sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    expires,
  });
}

export function clearSessionCookie(res: NextResponse): void {
  const secure = shouldUseSecureCookies();
  res.cookies.set(cookieName(secure), "", {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    expires: new Date(0),
  });
}

export function readSessionCookie(
  req: { cookies: { get: (n: string) => { value: string } | undefined } },
): string | undefined {
  return (
    req.cookies.get("__Secure-authjs.session-token")?.value ??
    req.cookies.get("authjs.session-token")?.value
  );
}
