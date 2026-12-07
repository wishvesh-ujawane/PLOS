import { env } from "@/lib/env";
import { randomBytes } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { SESSION_COOKIE_NAME, LEGACY_SESSION_COOKIE_NAMES } from "@/lib/auth-cookie-names";

const SESSION_DAYS = 30;

// Re-export so existing consumers (`@/lib/auth-cookie`) keep working.
export { SESSION_COOKIE_NAME };

function isHttpsRequest(req: NextRequest): boolean {
  const proto = req.headers.get("x-forwarded-proto");
  if (proto) return proto.split(",")[0]!.trim().toLowerCase() === "https";
  try {
    if (req.nextUrl.protocol === "https:") return true;
  } catch {
    /* ignore */
  }
  return env.NODE_ENV === "production";
}

/**
 * Create a DB Session row for the given user and attach the session cookie
 * to the response. Mirrors what NextAuth's PrismaAdapter does internally.
 */
export async function createSessionCookie(
  req: NextRequest,
  res: NextResponse,
  userId: string,
): Promise<void> {
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  const sessionToken = randomBytes(32).toString("hex");
  await prisma.session.create({
    data: { sessionToken, userId, expires },
  });
  const secure = isHttpsRequest(req);
  res.cookies.set(SESSION_COOKIE_NAME, sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    expires,
  });
}

export function clearSessionCookie(req: NextRequest, res: NextResponse): void {
  const secure = isHttpsRequest(req);
  for (const name of [SESSION_COOKIE_NAME, ...LEGACY_SESSION_COOKIE_NAMES]) {
    res.cookies.set(name, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: name.startsWith("__Secure-") ? true : secure,
      path: "/",
      expires: new Date(0),
    });
  }
}

export function readSessionCookie(req: NextRequest): string | undefined {
  for (const name of [SESSION_COOKIE_NAME, ...LEGACY_SESSION_COOKIE_NAMES]) {
    const value = req.cookies.get(name)?.value;
    if (value) return value;
  }
  return undefined;
}
