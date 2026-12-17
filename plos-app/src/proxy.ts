import { NextRequest, NextResponse } from "next/server";
import { env } from "@/lib/env";
import { mobileBearerToken } from "@/lib/mobile-client";
import { isSameOrigin, needsOriginCheck } from "@/lib/origin";
import { SESSION_COOKIE } from "@/lib/session-cookie";

/**
 * Next.js proxy (formerly middleware), ARCHITECTURE §7.2 and §7.4.
 *
 * - API: blocks cookie-authenticated state changes from other origins (CSRF).
 *   `defineRoute` repeats the check for defence in depth. The Android app's
 *   bearer requests have no Origin and pass, but only when they carry no
 *   session cookie.
 * - Pages: a fast redirect to /login when there's no session cookie (the
 *   `(app)` layout does the real check), plus a per-request CSP nonce.
 */
const PUBLIC_PAGES = ["/login", "/forgot", "/reset"];

function isPublicPage(pathname: string): boolean {
  return PUBLIC_PAGES.some((page) => pathname === page || pathname.startsWith(`${page}/`));
}

function forbidden(): NextResponse {
  return NextResponse.json(
    { ok: false, error: { code: "FORBIDDEN", message: "This request didn't come from PLOS." } },
    { status: 403, headers: { "Cache-Control": "no-store" } },
  );
}

/** CSP with a nonce for scripts; Next.js applies it to its own scripts during rendering. */
export function contentSecurityPolicy(nonce: string, https: boolean): string {
  const dev = env.NODE_ENV === "development";
  const storageHost = env.SUPABASE_URL ? new URL(env.SUPABASE_URL).origin : "";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // React `style` attributes and toast styles need inline styles; scripts stay nonce-only.
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${storageHost ? ` ${storageHost}` : ""}`,
    "font-src 'self' data:",
    // The browser PUTs vision images straight to a 60 s signed Storage URL (API §10.4).
    `connect-src 'self'${storageHost ? ` ${storageHost}` : ""}`,
    "manifest-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(https ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;

  if (pathname.startsWith("/api/")) {
    // The Android app's bearer requests have no Origin. Only a request without the
    // session cookie may skip the check: the v1 routes that don't use `defineRoute`
    // read the cookie whatever else is sent, so a cookie always needs its Origin.
    const appRequest = mobileBearerToken(req) !== null && !req.cookies.get(SESSION_COOKIE);
    if (needsOriginCheck(req.method, pathname) && !appRequest && !isSameOrigin(req, env.APP_URL)) {
      return forbidden();
    }
    return NextResponse.next();
  }

  if (!isPublicPage(pathname) && !req.cookies.get(SESSION_COOKIE)) {
    const url = new URL("/login", req.url);
    if (pathname !== "/") {
      url.searchParams.set("reason", "expired");
      url.searchParams.set("callbackUrl", `${pathname}${search}`);
    }
    return NextResponse.redirect(url);
  }

  const nonce = btoa(crypto.randomUUID());
  const https = req.headers.get("x-forwarded-proto")?.startsWith("https") ?? false;
  const csp = contentSecurityPolicy(nonce, https || req.nextUrl.protocol === "https:");
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  const res = NextResponse.next({ request: { headers: requestHeaders } });
  res.headers.set("Content-Security-Policy", csp);
  return res;
}

export const config = {
  // Everything except build assets and files in /public.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icons|manifest.json|robots.txt|sw.js|.*\\.(?:svg|png|jpg|jpeg|webp|ico)$).*)",
  ],
};
