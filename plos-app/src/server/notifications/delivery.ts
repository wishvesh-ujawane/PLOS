import "server-only";
import { Prisma, type Channel, type NotificationType } from "@/generated/prisma/client";
import { env } from "@/lib/env";
import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";
import { contentFor } from "@/lib/notifications";
import { deliverEmail } from "./email";
import { sendFcm } from "./fcm";
import { sendPush, type PushOptions, type PushOutcome } from "./push";
import { appIsThere } from "./rules";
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
/** Nothing was sent because the Android app schedules this type itself. */
const ON_DEVICE = "ON_DEVICE";

/**
 * The only types the server sends to the Android app. The app schedules the
 * rest on the phone, so they arrive offline (ARCHITECTURE §19.6).
 */
const SENT_TO_APP: ReadonlySet<NotificationType> = new Set(["APPROVALS_WAITING", "TEST"]);

export interface Notification {
  userId: string;
  type: NotificationType;
  refType: string | null;
  refId: string;
  slot: string;
}

type Claim = { attempt: number } | { existing: { status: string; errorCode?: string | null } };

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

interface Device {
  kind: "WEB_PUSH" | "FCM";
  endpoint: string;
  p256dh: string | null;
  auth: string | null;
}

async function sendToDevice(
  device: Device,
  type: NotificationType,
): Promise<{ outcome: PushOutcome; errorCode?: string }> {
  if (device.kind === "FCM") return sendFcm(device.endpoint, contentFor(type), pushOptions(type));
  // The database CHECK guarantees both keys on a Web Push row (DATABASE §10.2).
  if (!device.p256dh || !device.auth) return { outcome: "FAILED", errorCode: "NO_KEYS" };
  return sendPush(
    { endpoint: device.endpoint, p256dh: device.p256dh, auth: device.auth },
    pushPayload(type),
    pushOptions(type),
  );
}

/**
 * Pushes to the given (or every active) device; `sent` when at least one
 * accepted it. `ON_DEVICE` means nothing was sent and nothing needs to be: an
 * Android app seen lately schedules this type itself. One not seen for a week
 * may be gone, and its reminders have run out, so it doesn't count.
 */
export async function pushTo(
  userId: string,
  type: NotificationType,
  options: { subscriptionId?: string | undefined; now?: Date } = {},
): Promise<{ sent: boolean; errorCode?: string }> {
  const { subscriptionId, now = new Date() } = options;
  const subs = await prisma.pushSubscription.findMany({
    where: { userId, active: true, ...(subscriptionId ? { id: subscriptionId } : {}) },
    select: {
      id: true,
      kind: true,
      endpoint: true,
      p256dh: true,
      auth: true,
      lastSeenAt: true,
    },
  });
  if (subs.length === 0) return { sent: false, errorCode: "NO_DEVICE" };
  let sent = false;
  let onDevice = false;
  let tried = false;
  let errorCode: string | undefined;
  for (const s of subs) {
    if (s.kind === "FCM" && !SENT_TO_APP.has(type)) {
      if (appIsThere(s.lastSeenAt, now)) onDevice = true;
      continue;
    }
    tried = true;
    const r = await sendToDevice(s, type);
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
      // 404/410: the browser dropped this subscription, or the app's token is gone (API §10.3, §10.6).
      data: r.outcome === "GONE" ? { active: false } : { failureCount: { increment: 1 } },
    });
  }
  if (sent) return { sent };
  if (onDevice) return { sent, errorCode: ON_DEVICE };
  // Only Android apps that may be gone: no device to rely on.
  if (!tried) return { sent, errorCode: "NO_DEVICE" };
  return { sent, ...(errorCode ? { errorCode } : {}) };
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

/**
 * Push once (no retries: email is the fallback). A type the Android app
 * schedules itself counts as reached, so it gets no email fallback (FR-NOT-05).
 */
export async function pushLogged(
  n: Notification,
  key: string,
  now = new Date(),
): Promise<Delivery> {
  const c = await claim(n, "PUSH", key);
  if ("existing" in c) {
    const { status, errorCode } = c.existing;
    const reached = status === "SENT" || (status === "SKIPPED" && errorCode === ON_DEVICE);
    return { reached, now: false };
  }
  const r = await pushTo(n.userId, n.type, { now });
  if (r.sent) await finish(key, "SENT");
  else if (r.errorCode === ON_DEVICE) await finish(key, "SKIPPED", ON_DEVICE);
  else await finish(key, r.errorCode === "NO_DEVICE" ? "SKIPPED" : "FAILED", r.errorCode);
  return { reached: r.sent || r.errorCode === ON_DEVICE, now: r.sent };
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
