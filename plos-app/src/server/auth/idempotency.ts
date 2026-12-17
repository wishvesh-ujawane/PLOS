import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { sha256Hex } from "@/lib/ids";
import { logger } from "@/lib/logger";

/** Repeat-safe changes (API §3.6). Keys are kept for 24 h. */
export const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_KEY_LENGTH = 100;
const MAX_STORED_BYTES = 8 * 1024;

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
 * Returns the stored response for a repeated key with the same request, `null` for a
 * new (or expired) key, and throws `CONFLICT` when the key was used with another
 * request. `defineRoute` passes the method, path and body, so keys are route-scoped.
 */
export async function replayIdempotent(
  userId: string,
  key: string,
  body: unknown,
  now = new Date(),
): Promise<StoredResponse | null> {
  assertValidKey(key);
  const row = await prisma.idempotencyKey.findUnique({
    where: { userId_key: { userId, key } },
  });
  if (!row || row.createdAt.getTime() <= now.getTime() - IDEMPOTENCY_TTL_MS) return null;
  if (row.requestHash !== hashBody(body)) {
    throw new AppError("CONFLICT", "This request key was already used for different details.");
  }
  return { status: row.responseStatus, body: row.responseBody };
}

/** Saves a successful response so a retry with the same key gets it back. */
export async function storeIdempotent(
  userId: string,
  key: string,
  body: unknown,
  status: number,
  response: unknown,
  now = new Date(),
): Promise<void> {
  const serialized = JSON.stringify(response ?? null);
  if (Buffer.byteLength(serialized, "utf8") > MAX_STORED_BYTES) {
    logger.warn("idempotency_response_too_large", { userId, outcome: "not_stored" });
    return;
  }
  const data = {
    requestHash: hashBody(body),
    responseStatus: status,
    responseBody: JSON.parse(serialized) as Prisma.InputJsonValue,
    createdAt: now,
  };
  await prisma.idempotencyKey.upsert({
    where: { userId_key: { userId, key } },
    create: { userId, key, ...data },
    update: data,
  });
}
