import "server-only";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { randomToken, sha256Hex } from "@/lib/ids";
import { MOBILE_TOKEN_PREFIX } from "@/lib/mobile-client";
import { SESSION_COOKIE } from "@/lib/session-cookie";

/** Session lifetime rules (ARCHITECTURE §7.1, DATABASE §5.2). */
const DAY_MS = 24 * 60 * 60 * 1000;
export const SESSION_TTL_MS = 30 * DAY_MS;
export const SESSION_RENEW_BELOW_MS = 15 * DAY_MS;
const LAST_SEEN_INTERVAL_MS = 10 * 60 * 1000;
const USER_AGENT_MAX = 200;

/** How a session's token must arrive: WEB as the cookie, MOBILE as a bearer (§7.1a). */
export type SessionKind = "WEB" | "MOBILE";

const sessionUserSelect = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  theme: true,
} as const;

export interface SessionUser {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  theme: "SYSTEM" | "LIGHT" | "DARK";
}

export interface ResolvedSession {
  sessionId: string;
  user: SessionUser;
  expiresAt: Date;
  /** Set when the expiry was extended; the cookie must be re-issued with this date. */
  renewed: boolean;
}

export interface SessionCookie {
  name: string;
  value: string;
  httpOnly: true;
  secure: boolean;
  sameSite: "lax";
  path: "/";
  expires: Date;
  maxAge?: number;
}

export interface NewSession {
  sessionId: string;
  token: string;
  expiresAt: Date;
}

async function insertSession(
  userId: string,
  userAgent: string | null,
  kind: SessionKind,
  token: string,
  now: Date,
): Promise<NewSession> {
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  const row = await prisma.session.create({
    data: {
      userId,
      kind,
      tokenHash: sha256Hex(token),
      expiresAt,
      lastSeenAt: now,
      userAgent: userAgent ? userAgent.slice(0, USER_AGENT_MAX) : null,
    },
    select: { id: true },
  });
  return { sessionId: row.id, token, expiresAt };
}

/** A web session: the token goes into the `plos_session` cookie. */
export function createSession(
  userId: string,
  userAgent: string | null,
  now = new Date(),
): Promise<NewSession> {
  return insertSession(userId, userAgent, "WEB", randomToken(32), now);
}

/** An Android app session: the token is returned once and sent back as a bearer (§7.1a). */
export function createMobileSession(
  userId: string,
  userAgent: string | null,
  now = new Date(),
): Promise<NewSession> {
  return insertSession(
    userId,
    userAgent,
    "MOBILE",
    `${MOBILE_TOKEN_PREFIX}${randomToken(32)}`,
    now,
  );
}

/**
 * Looks a token up by its hash. Expired sessions are deleted and return `null`.
 * A session of another `kind` is `null` too: a web token never works as a
 * bearer, nor an app token as the cookie. With `renew`, a session with under
 * 15 days left is extended to 30.
 */
export async function resolveSession(
  token: string | undefined | null,
  options: { renew: boolean; now?: Date; kind?: SessionKind },
): Promise<ResolvedSession | null> {
  if (!token || token.length > 128) return null;
  const now = options.now ?? new Date();
  const row = await prisma.session.findUnique({
    where: { tokenHash: sha256Hex(token) },
    select: {
      id: true,
      kind: true,
      expiresAt: true,
      lastSeenAt: true,
      user: { select: sessionUserSelect },
    },
  });
  if (!row || row.kind !== (options.kind ?? "WEB")) return null;

  if (row.expiresAt.getTime() <= now.getTime()) {
    await prisma.session.deleteMany({ where: { id: row.id } });
    return null;
  }

  let expiresAt = row.expiresAt;
  let renewed = false;
  if (options.renew) {
    const needsRenewal = row.expiresAt.getTime() - now.getTime() < SESSION_RENEW_BELOW_MS;
    const stale = now.getTime() - row.lastSeenAt.getTime() >= LAST_SEEN_INTERVAL_MS;
    if (needsRenewal || stale) {
      if (needsRenewal) {
        expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
        renewed = true;
      }
      await prisma.session.update({
        where: { id: row.id },
        data: { lastSeenAt: now, ...(renewed ? { expiresAt } : {}) },
      });
    }
  }

  return { sessionId: row.id, user: row.user, expiresAt, renewed };
}

/** Ends one session; returns whose it was and its kind, or `null` when there was none. */
export async function deleteSessionByToken(
  token: string | undefined | null,
): Promise<{ userId: string; kind: SessionKind } | null> {
  if (!token) return null;
  const session = await prisma.session.findUnique({
    where: { tokenHash: sha256Hex(token) },
    select: { id: true, userId: true, kind: true },
  });
  if (!session) return null;
  await prisma.session.deleteMany({ where: { id: session.id } });
  return { userId: session.userId, kind: session.kind };
}

/** Deletes every session of a user, optionally keeping the current one. */
export async function deleteUserSessions(userId: string, exceptSessionId?: string): Promise<void> {
  await prisma.session.deleteMany({
    where: { userId, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) },
  });
}

/** True when the browser reached us over HTTPS (Vercel sets `x-forwarded-proto`). */
export function isHttps(req: Pick<NextRequest, "headers" | "nextUrl">): boolean {
  const proto = req.headers.get("x-forwarded-proto");
  if (proto) return proto.split(",")[0]?.trim().toLowerCase() === "https";
  return req.nextUrl.protocol === "https:";
}

/** Cookie flags per ARCHITECTURE §7.1: HttpOnly, SameSite=Lax, Path=/, Secure over HTTPS. */
export function sessionCookie(token: string, expiresAt: Date, secure: boolean): SessionCookie {
  return {
    name: SESSION_COOKIE,
    value: token,
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  };
}

export function clearedSessionCookie(secure: boolean): SessionCookie {
  return { ...sessionCookie("", new Date(0), secure), maxAge: 0 };
}
