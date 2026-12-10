import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import {
  CHANNELS,
  NOTIFICATION_INFO,
  NOTIFICATION_TYPES,
  type Channel,
  type NotificationType,
} from "@/lib/notifications";
import type { PrefsPutInput } from "@/lib/validations/notifications";

/**
 * Notification preferences (PRD FR-NOT-01..02, DATABASE §10.1). Defaults: every
 * type on push at its default time; email off, so email is the fallback when
 * push has no device or fails (FR-NOT-05). The owner can turn email on too.
 */
export interface PrefDto {
  type: NotificationType;
  channel: Channel;
  enabled: boolean;
  timeMin: number | null;
}

export function defaultPrefs(): PrefDto[] {
  return NOTIFICATION_TYPES.flatMap((type) =>
    CHANNELS.map((channel) => ({
      type,
      channel,
      enabled: channel === "PUSH",
      timeMin: NOTIFICATION_INFO[type].defaultTimeMin,
    })),
  );
}

/** Creates any missing default rows (sign-up and first read; safe to repeat). */
export async function ensureNotificationDefaults(
  db: Pick<Prisma.TransactionClient, "notificationPref">,
  userId: string,
): Promise<void> {
  await db.notificationPref.createMany({
    data: defaultPrefs().map((p) => ({ userId, ...p })),
    skipDuplicates: true,
  });
}

const order = (p: PrefDto) =>
  NOTIFICATION_TYPES.indexOf(p.type) * CHANNELS.length + CHANNELS.indexOf(p.channel);

export async function getPrefs(userId: string): Promise<PrefDto[]> {
  await ensureNotificationDefaults(prisma, userId);
  const rows = await prisma.notificationPref.findMany({
    where: { userId, type: { not: "TEST" } },
    select: { type: true, channel: true, enabled: true, timeMin: true },
  });
  return (rows as PrefDto[]).sort((a, b) => order(a) - order(b));
}

/** Replaces the whole set in one transaction. */
export async function putPrefs(userId: string, input: PrefsPutInput): Promise<PrefDto[]> {
  await prisma.$transaction(
    input.prefs.map((p) =>
      prisma.notificationPref.upsert({
        where: { userId_type_channel: { userId, type: p.type, channel: p.channel } },
        create: {
          userId,
          type: p.type,
          channel: p.channel,
          enabled: p.enabled,
          timeMin: p.timeMin ?? null,
        },
        update: { enabled: p.enabled, timeMin: p.timeMin ?? null },
      }),
    ),
  );
  return getPrefs(userId);
}
