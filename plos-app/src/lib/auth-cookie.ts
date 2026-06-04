import { randomBytes } from "node:crypto";
import type { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

const SESSION_DAYS = 30;

/**
 * Match NextAuth's default cookie-name logic: in production it expects the
 * `__Secure-authjs.session-token` cookie. We can't rely on NEXTAUTH_URL being
 * set in every environment, so use NODE_ENV (the same signal NextAuth uses).
 */
function shouldUseSecureCookies(): boolean {
  return process.env.NODE_ENV === "production";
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
