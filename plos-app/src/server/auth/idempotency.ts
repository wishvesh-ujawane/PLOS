import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { sha256Hex } from "@/lib/ids";
import { logger } from "@/lib/logger";

/**
 * Repeat-safe changes (API §3.6). Keys are kept for 7 days: a phone can be
 * offline for days after losing the answer to a change that did apply.
 */
export const IDEMPOTENCY_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** A claim older than any request can run (300 s) belongs to one that crashed. */
export const IDEMPOTENCY_CLAIM_MS = 6 * 60 * 1000;
const RETRY_AFTER_SECONDS = 5;
const MAX_KEY_LENGTH = 100;
const MAX_STORED_BYTES = 64 * 1024;

export interface StoredResponse {
  status: number;
  body: unknown;
}

function assertValidKey(key: string): void {
  if (key.length === 0 || key.length > MAX_KEY_LENGTH) {
    throw new AppError("VALIDATION_FAILED", undefined, {
      fields: { "Idempotency-Key": `Use 1 to ${MAX_KEY_LENGTH} characters.` },
    });
  }
}

function hashBody(body: unknown): string {
  return sha256Hex(JSON.stringify(body ?? null));
}

/**
 * Claims `key` before the change runs, so two copies of one request can't both
 * apply. Returns `null` when this request should run (then call
 * `storeIdempotent` or `releaseIdempotent`), or the first request's stored
 * response. Throws `CONFLICT` when the key was used for another request, and
 * `RATE_LIMITED` (retry shortly) while the first copy is still running.
 * `defineRoute` passes the method, path and body, so keys are route-scoped.
 */
export async function claimIdempotent(
  userId: string,
  key: string,
  body: unknown,
  now = new Date(),
): Promise<StoredResponse | null> {
  assertValidKey(key);
  const requestHash = hashBody(body);
  const { count } = await prisma.idempotencyKey.createMany({
    data: [{ userId, key, requestHash, createdAt: now }],
    skipDuplicates: true,
  });
  if (count === 1) return null;

  const row = await prisma.idempotencyKey.findUnique({ where: { userId_key: { userId, key } } });
  // Released between the two statements: the first copy failed, so the client may try again.
  if (!row) throw stillRunning();
  const age = now.getTime() - row.createdAt.getTime();
  const expired = age >= IDEMPOTENCY_TTL_MS;
  if (!expired && row.requestHash !== requestHash) {
    throw new AppError("CONFLICT", "This request key was already used for different details.");
  }
  if (!expired && row.responseStatus !== null) {
    return { status: row.responseStatus, body: row.responseBody };
  }
  if (!expired && age < IDEMPOTENCY_CLAIM_MS) throw stillRunning();
  // Expired, or its request crashed: take it over, unless another copy just did.
  const taken = await prisma.idempotencyKey.updateMany({
    where: { userId, key, createdAt: row.createdAt },
    data: { requestHash, responseStatus: null, responseBody: Prisma.DbNull, createdAt: now },
  });
  if (taken.count === 0) throw stillRunning();
  return null;
}

function stillRunning(): AppError {
  return new AppError("RATE_LIMITED", "This change is still being saved. Try again in a moment.", {
    retryAfterSeconds: RETRY_AFTER_SECONDS,
  });
}

/** The change failed, so nothing was saved: a retry with the same key runs again. */
export async function releaseIdempotent(userId: string, key: string): Promise<void> {
  await prisma.idempotencyKey.deleteMany({ where: { userId, key, responseStatus: null } });
}

/** Saves a successful response so a retry with the same key gets it back. */
export async function storeIdempotent(
  userId: string,
  key: string,
  status: number,
  response: unknown,
): Promise<void> {
  const serialized = JSON.stringify(response ?? null);
  if (Buffer.byteLength(serialized, "utf8") > MAX_STORED_BYTES) {
    logger.warn("idempotency_response_too_large", { userId, outcome: "not_stored" });
    await releaseIdempotent(userId, key);
    return;
  }
  await prisma.idempotencyKey.updateMany({
    where: { userId, key },
    data: {
      responseStatus: status,
      responseBody: JSON.parse(serialized) as Prisma.InputJsonValue,
    },
  });
}
