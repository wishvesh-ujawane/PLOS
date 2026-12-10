/**
 * Same-origin check for cookie-authenticated state changes (ARCHITECTURE §7.4).
 * Dependency-free so the proxy and route wrapper share it. The `Origin` header
 * must equal the request's own origin or the configured app URL; a missing
 * header fails closed.
 */
export const SAFE_METHODS: ReadonlySet<string> = new Set(["GET", "HEAD", "OPTIONS"]);

/** Paths that authenticate with a bearer secret or token instead of a cookie. */
const ORIGIN_EXEMPT_PREFIXES = ["/api/cron/", "/api/ext/"];

export function isSameOrigin(req: Request, appUrl?: string): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  if (origin === new URL(req.url).origin) return true;
  return appUrl ? origin === new URL(appUrl).origin : false;
}

/** True when a request must pass the origin check before reaching an API handler. */
export function needsOriginCheck(method: string, pathname: string): boolean {
  if (SAFE_METHODS.has(method.toUpperCase())) return false;
  if (!pathname.startsWith("/api/")) return false;
  return !ORIGIN_EXEMPT_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}
