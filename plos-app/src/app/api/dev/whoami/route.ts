import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";

/**
 * DEV-ONLY debug endpoint. GET /api/dev/whoami
 * Shows which auth cookies the browser sent, what auth() resolves to,
 * and whether a matching Session row exists in the DB.
 *
 * Returns 404 in production.
 */
export async function GET(req: NextRequest) {
  if (process.env.NODE_ENV === "production") {
    return new NextResponse("Not found", { status: 404 });
  }

  const cookies = req.cookies.getAll().map((c) => ({
    name: c.name,
    valueLength: c.value.length,
  }));

  const secureToken = req.cookies.get("__Secure-authjs.session-token")?.value;
  const plainToken = req.cookies.get("authjs.session-token")?.value;
  const token = secureToken ?? plainToken;

  let dbSession: { userId: string; expires: Date } | null = null;
  if (token) {
    dbSession = await prisma.session.findUnique({
      where: { sessionToken: token },
      select: { userId: true, expires: true },
    });
  }

  let session = null;
  try {
    session = await auth();
  } catch (err) {
    session = { error: (err as Error).message };
  }

  return NextResponse.json({
    nextAuthUrl: process.env.NEXTAUTH_URL,
    nodeEnv: process.env.NODE_ENV,
    cookies,
    hasSecureSessionCookie: !!secureToken,
    hasPlainSessionCookie: !!plainToken,
    dbSessionFound: !!dbSession,
    dbSession,
    authResolves: session,
  });
}
