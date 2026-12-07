import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { SESSION_COOKIE } from "@/lib/session-cookie";
import { resolveSession, sessionCookie, type ResolvedSession } from "./session";

/** Caller details used for rate limits and the session's device label. */
export interface ClientInfo {
  ip: string;
  userAgent: string | null;
}

/** Vercel sets `x-real-ip` / `x-forwarded-for` itself, so clients can't choose their IP. */
export function clientInfo(req: Request): ClientInfo {
  const ip =
    req.headers.get("x-real-ip")?.trim() ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown";
  return { ip, userAgent: req.headers.get("user-agent") };
}

/**
 * Server components and layouts: the signed-in session or `null`. Never renews,
 * because cookies can't be set while rendering; API calls renew instead.
 */
export const getPageSession = cache(async (): Promise<ResolvedSession | null> => {
  const store = await cookies();
  return resolveSession(store.get(SESSION_COOKIE)?.value, { renew: false });
});

/**
 * Route handlers that don't use `defineRoute` (v1 `requireUserId`): resolves the
 * session from the request cookies and re-issues the cookie when it was renewed.
 */
export async function getRouteSession(): Promise<ResolvedSession | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  const session = await resolveSession(token, { renew: true });
  if (session?.renewed && token) {
    const proto = (await headers()).get("x-forwarded-proto")?.split(",")[0]?.trim();
    store.set(sessionCookie(token, session.expiresAt, proto === "https"));
  }
  return session;
}
