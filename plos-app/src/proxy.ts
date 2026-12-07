import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAMES } from "@/lib/auth-cookie-names";
import { publicEnv } from "@/lib/env-public";
import { isSameOrigin, needsOriginCheck } from "@/lib/origin";

/**
 * Next.js proxy (formerly middleware).
 *
 * - API: blocks cookie-authenticated state changes from other origins (CSRF,
 *   ARCHITECTURE §7.4). `defineRoute` repeats the check for defence in depth.
 * - Pages: only checks the session cookie's presence; real validation happens
 *   in the (app) layout via `auth()`.
 *
 * Cookie names come from `@/lib/auth-cookie-names` (no Node deps) so the
 * canonical session cookie name lives in exactly one place.
 */
export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (pathname.startsWith("/api/")) {
    if (
      needsOriginCheck(req.method, pathname) &&
      !isSameOrigin(req, publicEnv.appUrl || undefined)
    ) {
      return NextResponse.json(
        {
          ok: false,
          error: { code: "FORBIDDEN", message: "This request didn't come from PLOS." },
        },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.next();
  }

  const hasSession = SESSION_COOKIE_NAMES.some((name) => req.cookies.get(name));
  if (hasSession) return NextResponse.next();

  const url = new URL("/login", req.url);
  url.searchParams.set("callbackUrl", req.nextUrl.href);
  return NextResponse.redirect(url);
}

export const config = {
  // API routes: origin guard only; handlers authenticate via requireUserId().
  // Pages: /login, /forgot, /reset, /verify are auth flow pages and must be
  // reachable without a session.
  matcher: [
    "/api/:path*",
    "/((?!api|login|forgot|reset|verify|_next/static|_next/image|favicon.ico|icons).*)",
  ],
};
