import { randomBytes } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

const SESSION_DAYS = 30;

/**
 * Single, environment-independent cookie name for the session token.
 * Pinned in NextAuth's `cookies.sessionToken.name` so reads and writes
 * always agree, regardless of NEXTAUTH_URL / NODE_ENV.
 */
export const SESSION_COOKIE_NAME = "plos.session-token";

// Legacy NextAuth default names we may still encounter on returning users.
// Clear them on sign-out so they can't shadow the new one.
const LEGACY_COOKIE_NAMES = [
  "__Secure-authjs.session-token",
  "authjs.session-token",
];

function isHttpsRequest(req: NextRequest): boolean {
  const proto = req.headers.get("x-forwarded-proto");
  if (proto) return proto.split(",")[0]!.trim().toLowerCase() === "https";
  try {
    if (req.nextUrl.protocol === "https:") return true;
  } catch {
    /* ignore */
  }
  return process.env.NODE_ENV === "production";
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
  for (const name of [SESSION_COOKIE_NAME, ...LEGACY_COOKIE_NAMES]) {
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
  return (
    req.cookies.get(SESSION_COOKIE_NAME)?.value ??
    req.cookies.get("__Secure-authjs.session-token")?.value ??
    req.cookies.get("authjs.session-token")?.value
  );
}


