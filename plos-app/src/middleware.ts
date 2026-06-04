import { NextRequest, NextResponse } from "next/server";

/**
 * Edge-safe middleware. Just checks for the session cookie's presence.
 * Real validation happens in the (app) layout via `auth()` (Node runtime,
 * Prisma adapter, database sessions).
 *
 * NextAuth's middleware helper would try to JWE-decrypt the cookie, which
 * fails for DB-strategy sessions whose cookie is a raw token.
 */
const SESSION_COOKIES = [
  "__Secure-authjs.session-token",
  "authjs.session-token",
];

export default function middleware(req: NextRequest) {
  const hasSession = SESSION_COOKIES.some((name) => req.cookies.get(name));
  if (hasSession) return NextResponse.next();

  const url = new URL("/login", req.url);
  url.searchParams.set("callbackUrl", req.nextUrl.href);
  return NextResponse.redirect(url);
}

export const config = {
  // Protect pages only. API routes handle auth via requireUserId().
  matcher: [
    "/((?!api|login|verify|_next/static|_next/image|favicon.ico|icons).*)",
  ],
};
