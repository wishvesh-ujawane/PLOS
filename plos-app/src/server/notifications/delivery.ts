import "server-only";
import { Prisma, type Channel, type NotificationType } from "@/generated/prisma/client";
import { env } from "@/lib/env";
import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";
import { deliverEmail } from "./email";
import { sendPush, type PushOptions } from "./push";
import { emailFor, pushPayload } from "./templates";

/**
 * Sending one notification on one channel, logged once (ARCHITECTURE §5.7,
 * API §10.2–10.3). The `notification_logs.key` row is claimed before sending,
 * so a repeated or overlapping tick never sends twice. Email failures that may
 * pass later are retried by later ticks (3 attempts in all); push isn't
 * retried, because a failed push falls back to email straight away.
 */
export const MAX_ATTEMPTS = 3;
const RETRY_PREFIX = "RETRY:";
const SENDING = "SENDING";

export interface Notification {
  userId: string;
  type: NotificationType;
  refType: string | null;
  refId: string;
  slot: string;
}

type Claim = { attempt: number } | { existing: { status: string } };

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

async function claim(n: Notification, channel: Channel, key: string): Promise<Claim> {
  try {
    await prisma.notificationLog.create({
      data: {
        userId: n.userId,
        key,
        type: n.type,
        channel,
        refType: n.refType,
        refId: n.refId,
        status: "FAILED",
        errorCode: SENDING,
      },
    });
    return { attempt: 1 };
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
  }
  const row = await prisma.notificationLog.findUnique({
    where: { key },
    select: { status: true, attempts: true, errorCode: true },
  });
  if (!row) return { existing: { status: "FAILED" } };
  const retryable =
    channel === "EMAIL" &&
    row.status === "FAILED" &&
    (row.errorCode ?? "").startsWith(RETRY_PREFIX) &&
    row.attempts < MAX_ATTEMPTS;
  if (!retryable) return { existing: row };
  const { count } = await prisma.notificationLog.updateMany({
    where: { key, attempts: row.attempts, errorCode: row.errorCode },
    data: { attempts: row.attempts + 1, errorCode: SENDING },
  });
  return count === 1 ? { attempt: row.attempts + 1 } : { existing: row };
}

async function finish(key: string, status: "SENT" | "FAILED" | "SKIPPED", errorCode?: string) {
  await prisma.notificationLog.update({
    where: { key },
    data: { status, errorCode: errorCode ?? null, sentAt: status === "SENT" ? new Date() : null },
  });
}

function pushOptions(type: NotificationType): PushOptions {
  const medicine = type === "MEDICATION";
  return {
    ttlSeconds: medicine ? 3600 : 4 * 3600,
    urgency: medicine ? "high" : "normal",
    topic: type.replace(/_/g, "-").toLowerCase(),
  };
}

/** Pushes to the given (or every active) device; true when at least one accepted it. */
export async function pushTo(
  userId: string,
  type: NotificationType,
  subscriptionId?: string,
): Promise<{ sent: boolean; errorCode?: string }> {
  const subs = await prisma.pushSubscription.findMany({
    where: { userId, active: true, ...(subscriptionId ? { id: subscriptionId } : {}) },
  });
  if (subs.length === 0) return { sent: false, errorCode: "NO_DEVICE" };
  let sent = false;
  let errorCode: string | undefined;
  for (const s of subs) {
    const r = await sendPush(s, pushPayload(type), pushOptions(type));
    if (r.outcome === "SENT") {
      sent = true;
      await prisma.pushSubscription.update({
        where: { id: s.id },
        data: { failureCount: 0, lastSuccessAt: new Date() },
      });
      continue;
    }
    errorCode ??= r.errorCode;
    await prisma.pushSubscription.update({
      where: { id: s.id },
      // 404/410: the browser dropped this subscription (API §10.3).
      data: r.outcome === "GONE" ? { active: false } : { failureCount: { increment: 1 } },
    });
  }
  return sent ? { sent } : { sent, ...(errorCode ? { errorCode } : {}) };
}

export async function emailTo(
  to: string,
  type: NotificationType,
  idempotencyKey: string,
): Promise<{ sent: boolean; retry: boolean; errorCode?: string }> {
  const r = await deliverEmail({ to, ...emailFor(type, env.APP_URL ?? ""), idempotencyKey });
  return {
    sent: r.outcome === "SENT",
    retry: r.outcome === "RETRY",
    ...(r.errorCode ? { errorCode: r.errorCode } : {}),
  };
}

/** `reached`: delivered now or on an earlier tick; `now`: delivered by this call. */
export interface Delivery {
  reached: boolean;
  now: boolean;
}

/** Push once (no retries: email is the fallback). */
export async function pushLogged(n: Notification, key: string): Promise<Delivery> {
  const c = await claim(n, "PUSH", key);
  if ("existing" in c) return { reached: c.existing.status === "SENT", now: false };
  const r = await pushTo(n.userId, n.type);
  if (r.sent) await finish(key, "SENT");
  else await finish(key, r.errorCode === "NO_DEVICE" ? "SKIPPED" : "FAILED", r.errorCode);
  return { reached: r.sent, now: r.sent };
}

export async function emailLogged(n: Notification, key: string, to: string): Promise<Delivery> {
  const c = await claim(n, "EMAIL", key);
  if ("existing" in c) return { reached: c.existing.status === "SENT", now: false };
  const r = await emailTo(to, n.type, key);
  if (r.sent) {
    await finish(key, "SENT");
    return { reached: true, now: true };
  }
  const code = r.errorCode ?? "UNKNOWN";
  await finish(
    key,
    "FAILED",
    r.retry && c.attempt < MAX_ATTEMPTS ? `${RETRY_PREFIX}${code}` : code,
  );
  logger.warn("notification_email_failed", {
    userId: n.userId,
    errorCode: code,
    attempt: c.attempt,
  });
  return { reached: false, now: false };
}
