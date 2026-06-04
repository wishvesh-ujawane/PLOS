import { randomBytes } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

const SESSION_DAYS = 30;

/**
 * Mirror NextAuth's default cookie-name logic: NextAuth picks the
 * `__Secure-` prefixed cookie when the request comes in over HTTPS.
 * We must agree, otherwise the cookie we set won't be the one the
 * adapter reads back.
 *
 * Detect HTTPS via the `x-forwarded-proto` header (set by Vercel,
 * Codespaces, and any reverse proxy) with NODE_ENV=production as a
 * fallback so direct HTTPS deployments still work.
 */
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

function cookieName(secure: boolean) {
  return secure ? "__Secure-authjs.session-token" : "authjs.session-token";
}

/**
 * Create a DB Session row for the given user and attach the auth cookie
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
  res.cookies.set(cookieName(secure), sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    expires,
  });
}

export function clearSessionCookie(req: NextRequest, res: NextResponse): void {
  const secure = isHttpsRequest(req);
  // Clear BOTH variants in case a previous deploy set the other one.
  for (const name of ["__Secure-authjs.session-token", "authjs.session-token"]) {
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
    req.cookies.get("__Secure-authjs.session-token")?.value ??
    req.cookies.get("authjs.session-token")?.value
  );
}

