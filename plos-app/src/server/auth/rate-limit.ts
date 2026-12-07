import "server-only";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { sha256Hex } from "@/lib/ids";

/** One fixed-window limit (API §11). */
export interface RateLimitRule {
  /** Counter key, e.g. `signin:ip:<ip>`. Use `rateLimitKey` so emails are hashed. */
  key: string;
  limit: number;
  windowSeconds: number;
}

/** Builds a counter key; `{ hash }` parts (emails) are normalised and hashed (DATABASE §15.2). */
export function rateLimitKey(scope: string, ...parts: Array<string | { hash: string }>): string {
  const encoded = parts.map((part) =>
    typeof part === "string" ? part : sha256Hex(part.hash.trim().toLowerCase()),
  );
  return [scope, ...encoded].join(":");
}

interface CounterRow {
  window_start: Date;
  count: number;
}

function retryAfter(windowStart: Date, windowSeconds: number, now: Date): number {
  const endsAt = windowStart.getTime() + windowSeconds * 1000;
  return Math.max(1, Math.ceil((endsAt - now.getTime()) / 1000));
}

/**
 * Counts one hit and throws `RATE_LIMITED` once the window's limit is exceeded.
 * A single atomic upsert, so concurrent requests can't slip past the limit.
 */
export async function consumeRateLimit(rule: RateLimitRule, now = new Date()): Promise<void> {
  const expiredBefore = new Date(now.getTime() - rule.windowSeconds * 1000);
  const rows = await prisma.$queryRaw<CounterRow[]>`
    INSERT INTO rate_limits AS r (key, window_start, count)
    VALUES (${rule.key}, ${now}, 1)
    ON CONFLICT (key) DO UPDATE SET
      window_start = CASE WHEN r.window_start <= ${expiredBefore} THEN EXCLUDED.window_start ELSE r.window_start END,
      count = CASE WHEN r.window_start <= ${expiredBefore} THEN 1 ELSE r.count + 1 END
    RETURNING window_start, count`;
  const row = rows[0];
  if (row && row.count > rule.limit) {
    throw new AppError("RATE_LIMITED", undefined, {
      retryAfterSeconds: retryAfter(row.window_start, rule.windowSeconds, now),
    });
  }
}

/**
 * Throws `RATE_LIMITED` if the limit is already reached, without counting a hit.
 * Pairs with `consumeRateLimit` for "failures only" limits such as sign-in.
 */
export async function assertUnderRateLimit(rule: RateLimitRule, now = new Date()): Promise<void> {
  const row = await prisma.rateLimit.findUnique({ where: { key: rule.key } });
  if (!row) return;
  const expired = row.windowStart.getTime() <= now.getTime() - rule.windowSeconds * 1000;
  if (!expired && row.count >= rule.limit) {
    throw new AppError("RATE_LIMITED", undefined, {
      retryAfterSeconds: retryAfter(row.windowStart, rule.windowSeconds, now),
    });
  }
}
