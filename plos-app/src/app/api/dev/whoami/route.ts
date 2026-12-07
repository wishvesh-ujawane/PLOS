import { env } from "@/lib/env";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { SESSION_COOKIE_NAME, readSessionCookie } from "@/lib/auth-cookie";

/**
 * DEV-ONLY debug endpoint. GET /api/dev/whoami
 * Shows which auth cookies the browser sent, what auth() resolves to,
 * and whether a matching Session row exists in the DB.
 *
 * Returns 404 in production.
 */
export async function GET(req: NextRequest) {
  if (env.NODE_ENV === "production") {
    return new NextResponse("Not found", { status: 404 });
  }

  const cookies = req.cookies.getAll().map((c) => ({
    name: c.name,
    valueLength: c.value.length,
    valuePreview: c.value.slice(0, 8) + "…",
  }));

  const token = readSessionCookie(req);

  let dbSession: { userId: string; expires: Date } | null = null;
  if (token) {
    dbSession = await prisma.session.findUnique({
      where: { sessionToken: token },
      select: { userId: true, expires: true },
    });
  }

  let session: unknown = null;
  let authError: string | null = null;
  try {
    session = await auth();
  } catch (err) {
    authError = (err as Error).message;
  }

  return NextResponse.json(
    {
      nextAuthUrl: env.NEXTAUTH_URL,
      nodeEnv: env.NODE_ENV,
      requestUrl: req.url,
      xForwardedProto: req.headers.get("x-forwarded-proto"),
      sessionCookieName: SESSION_COOKIE_NAME,
      pinnedCookieFound: !!req.cookies.get(SESSION_COOKIE_NAME),
      legacyCookies: {
        secure: !!req.cookies.get("__Secure-authjs.session-token"),
        plain: !!req.cookies.get("authjs.session-token"),
      },
      allCookies: cookies,
      tokenUsedForLookup: token ? `${token.slice(0, 8)}… (len=${token.length})` : null,
      dbSessionFound: !!dbSession,
      dbSession,
      authResolves: session,
      authError,
    },
    { status: 200 },
  );
}
