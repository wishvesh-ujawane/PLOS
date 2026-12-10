import "server-only";
import type { ApiToken, TokenScope } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { constantTimeEqual, hmacSha256Hex, randomToken } from "@/lib/ids";
import { logger } from "@/lib/logger";

/**
 * Personal access tokens (ARCHITECTURE §7.2, API §2.1, §7.17, DATABASE §5.4).
 * Format `plos_pat_<id>_<secret>`; only HMAC-SHA-256(secret, APP_SECRET) is
 * stored. Token routes never accept cookies, and cookie routes never accept tokens.
 */
const PREFIX = "plos_pat_";

export interface TokenDto {
  id: string;
  name: string;
  scopes: TokenScope[];
  allowedOrigin: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export function toTokenDto(t: ApiToken): TokenDto {
  return {
    id: t.id,
    name: t.name,
    scopes: t.scopes,
    allowedOrigin: t.allowedOrigin,
    lastUsedAt: t.lastUsedAt?.toISOString() ?? null,
    revokedAt: t.revokedAt?.toISOString() ?? null,
    createdAt: t.createdAt.toISOString(),
  };
}

function appSecret(): string {
  if (!env.APP_SECRET) {
    logger.error("app_secret_missing", { feature: "api_tokens", outcome: "refused" });
    throw new AppError("INTERNAL", "Access tokens aren't configured on this server.");
  }
  return env.APP_SECRET;
}

/** Splits `plos_pat_<id>_<secret>`; ids are cuids (no underscore), secrets may contain one. */
export function parseToken(raw: string): { id: string; secret: string } | null {
  if (!raw.startsWith(PREFIX)) return null;
  const rest = raw.slice(PREFIX.length);
  const split = rest.indexOf("_");
  if (split <= 0 || split === rest.length - 1) return null;
  const id = rest.slice(0, split);
  const secret = rest.slice(split + 1);
  if (!/^[a-z0-9]{10,40}$/.test(id) || secret.length < 20 || secret.length > 100) return null;
  return { id, secret };
}

export async function listTokens(userId: string): Promise<TokenDto[]> {
  const rows = await prisma.apiToken.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
  });
  return rows.map(toTokenDto);
}

/** Creates a token; the full secret is returned here only (API §7.17). */
export async function createToken(
  userId: string,
  input: { name: string; scopes: TokenScope[]; allowedOrigin: string | null },
): Promise<{ token: TokenDto; secret: string }> {
  const key = appSecret();
  const secret = randomToken(32);
  const row = await prisma.apiToken.create({
    data: {
      userId,
      name: input.name.trim(),
      scopes: input.scopes,
      allowedOrigin: input.allowedOrigin,
      secretHash: hmacSha256Hex(key, secret),
    },
  });
  return { token: toTokenDto(row), secret: `${PREFIX}${row.id}_${secret}` };
}

export async function revokeToken(userId: string, id: string): Promise<TokenDto> {
  const row = await prisma.apiToken.findFirst({ where: { id, userId } });
  if (!row) throw new AppError("NOT_FOUND", "This token doesn't exist.");
  if (row.revokedAt) return toTokenDto(row);
  return toTokenDto(
    await prisma.apiToken.update({ where: { id }, data: { revokedAt: new Date() } }),
  );
}

export interface TokenCaller {
  userId: string;
  tokenId: string;
}

/**
 * Authenticates a token request: bearer only (cookies ignored), HMAC match,
 * not revoked, scope present, and `Origin` equal to the token's allowed origin.
 * Unknown or wrong token → 401; revoked, wrong scope or wrong origin → 403.
 */
export async function requireToken(req: Request, scope: TokenScope): Promise<TokenCaller> {
  const header = req.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  const parsed = match ? parseToken(match[1]!) : null;
  if (!parsed) throw new AppError("UNAUTHENTICATED", "A valid access token is required.");

  const row = await prisma.apiToken.findUnique({ where: { id: parsed.id } });
  const valid =
    row !== null && constantTimeEqual(hmacSha256Hex(appSecret(), parsed.secret), row.secretHash);
  if (!row || !valid) throw new AppError("UNAUTHENTICATED", "A valid access token is required.");

  if (row.revokedAt) throw new AppError("FORBIDDEN", "This access token was revoked.");
  if (!row.scopes.includes(scope))
    throw new AppError("FORBIDDEN", "This access token can't do that.");
  if (row.allowedOrigin && req.headers.get("origin") !== row.allowedOrigin) {
    throw new AppError("FORBIDDEN", "This access token can't be used from this site.");
  }

  await prisma.apiToken.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } });
  return { userId: row.userId, tokenId: row.id };
}

/** True when `origin` is the allowed origin of an active token with `scope` (CORS, API §8.2). */
export async function isTokenOrigin(origin: string | null, scope: TokenScope): Promise<boolean> {
  if (!origin) return false;
  const row = await prisma.apiToken.findFirst({
    where: { allowedOrigin: origin, revokedAt: null, scopes: { has: scope } },
    select: { id: true },
  });
  return row !== null;
}
