import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import type { SubscriptionInput, TestInput } from "@/lib/validations/notifications";
import { emailTo, pushTo } from "./delivery";
import { logKey } from "./rules";

/**
 * Push devices and the test send (API §7.17, DESIGN §8.27). Subscription keys
 * are Secret (DATABASE §15.1): they're stored but never returned, and neither
 * is the Android app's device token.
 */
export interface DeviceDto {
  id: string;
  kind: "WEB_PUSH" | "FCM";
  deviceLabel: string;
  active: boolean;
  failureCount: number;
  lastSuccessAt: string | null;
  /** The Android app only: when it last registered; after a week without, email takes over. */
  lastSeenAt: string | null;
}

const NOT_FOUND = "This device isn't registered.";

export async function listDevices(userId: string): Promise<DeviceDto[]> {
  const rows = await prisma.pushSubscription.findMany({
    where: { userId },
    orderBy: [{ active: "desc" }, { updatedAt: "desc" }],
    select: {
      id: true,
      kind: true,
      deviceLabel: true,
      active: true,
      failureCount: true,
      lastSuccessAt: true,
      lastSeenAt: true,
    },
  });
  return rows.map((r) => ({
    ...r,
    lastSuccessAt: r.lastSuccessAt?.toISOString() ?? null,
    lastSeenAt: r.lastSeenAt?.toISOString() ?? null,
  }));
}

/**
 * Registers this browser or the Android app. The same endpoint or token again
 * (e.g. after re-allowing notifications) is updated and reactivated. The app
 * registers on every start and sync, which also shows it's still installed.
 */
export async function registerDevice(
  userId: string,
  input: SubscriptionInput,
  now = new Date(),
): Promise<{ id: string }> {
  const target =
    input.kind === "FCM"
      ? { kind: input.kind, endpoint: input.token, p256dh: null, auth: null }
      : {
          kind: input.kind,
          endpoint: input.endpoint,
          p256dh: input.keys.p256dh,
          auth: input.keys.auth,
        };
  const { endpoint, ...keys } = target;
  const data = {
    userId,
    ...keys,
    deviceLabel: input.deviceLabel,
    active: true,
    failureCount: 0,
    ...(input.kind === "FCM" ? { lastSeenAt: now } : {}),
  };
  const row = await prisma.pushSubscription.upsert({
    where: { endpoint },
    create: { endpoint, ...data },
    update: data,
    select: { id: true },
  });
  return row;
}

export async function removeDevice(userId: string, id: string): Promise<null> {
  const { count } = await prisma.pushSubscription.deleteMany({ where: { id, userId } });
  if (count === 0) throw new AppError("NOT_FOUND", NOT_FOUND);
  return null;
}

/**
 * Stops counting on the owner's Android apps: they were signed out (sign-out, or
 * a password change or reset). An app that signs in again registers again.
 */
export function deactivateApps(
  db: Pick<Prisma.TransactionClient, "pushSubscription">,
  userId: string,
): Prisma.PrismaPromise<Prisma.BatchPayload> {
  return db.pushSubscription.updateMany({
    where: { userId, kind: "FCM", active: true },
    data: { active: false },
  });
}

/** "Send test": now, to one device or all of them, or by email; quiet hours don't apply. */
export async function sendTest(
  userId: string,
  input: TestInput,
  now = new Date(),
): Promise<{ status: "SENT" | "FAILED" | "SKIPPED" }> {
  if (input.subscriptionId) {
    const owned = await prisma.pushSubscription.count({
      where: { id: input.subscriptionId, userId },
    });
    if (owned === 0) throw new AppError("NOT_FOUND", NOT_FOUND);
  }
  const key = logKey("TEST", userId, now.toISOString(), input.channel);
  const log = await prisma.notificationLog.create({
    data: {
      userId,
      key,
      type: "TEST",
      channel: input.channel,
      status: "FAILED",
      errorCode: "SENDING",
    },
  });
  let status: "SENT" | "FAILED" | "SKIPPED";
  let errorCode: string | undefined;
  if (input.channel === "PUSH") {
    const r = await pushTo(userId, "TEST", { subscriptionId: input.subscriptionId, now });
    status = r.sent ? "SENT" : r.errorCode === "NO_DEVICE" ? "SKIPPED" : "FAILED";
    errorCode = r.errorCode;
  } else {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true },
    });
    const r = await emailTo(user.email, "TEST", key);
    status = r.sent ? "SENT" : "FAILED";
    errorCode = r.errorCode;
  }
  await prisma.notificationLog.update({
    where: { id: log.id },
    data: {
      status,
      errorCode: status === "SENT" ? null : (errorCode ?? null),
      sentAt: status === "SENT" ? now : null,
    },
  });
  return { status };
}
