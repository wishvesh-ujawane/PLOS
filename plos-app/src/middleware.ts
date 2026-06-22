import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAMES } from "@/lib/auth-cookie-names";

/**
 * Edge-safe middleware. Just checks for the session cookie's presence.
 * Real validation happens in the (app) layout via `auth()` (Node runtime,
 * Prisma adapter, database sessions).
 *
 * Cookie names come from `@/lib/auth-cookie-names` (Edge-safe, no Node deps)
 * so the canonical session cookie name lives in exactly one place.
 */

export default function middleware(req: NextRequest) {
  const hasSession = SESSION_COOKIE_NAMES.some((name) => req.cookies.get(name));
  if (hasSession) return NextResponse.next();

  const url = new URL("/login", req.url);
  url.searchParams.set("callbackUrl", req.nextUrl.href);
  return NextResponse.redirect(url);
}

export const config = {
  // Protect pages only. API routes handle auth via requireUserId().
  // /login, /forgot, /reset, /verify are auth flow pages — must be reachable
  // without a session.
  matcher: [
    "/((?!api|login|forgot|reset|verify|_next/static|_next/image|favicon.ico|icons).*)",
  ],
};
