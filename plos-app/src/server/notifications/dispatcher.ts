import "server-only";
import type { NotificationType } from "@/generated/prisma/client";
import { toDbDate, weekStart } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { daysUntil } from "@/lib/health";
import {
  checkupDue,
  keyDateDue,
  medicationDue,
  scheduledDue,
  type QuietHours,
} from "@/lib/notifications";
import { isSunday } from "@/lib/reviews";
import { listCheckups } from "@/server/health/checkups";
import { dosesOn } from "@/server/health/medicines";
import { upcomingKeyDates } from "@/server/relations/service";
import { defaultPrefs, type PrefDto } from "./prefs";
import { emailLogged, pushLogged, type Notification } from "./delivery";
import { APPROVAL_WAIT_MS, logKey } from "./rules";

/**
 * The notification dispatcher (ARCHITECTURE §5.6–5.7, PRD FR-NOT-01..05), run
 * for each user on every tick. It works out what is due now, then sends each
 * one by push and/or email: email when it's turned on for the type, or as the
 * fallback when push is on but reached no device.
 */
export interface DispatchContext {
  now: Date;
  today: string;
  minutesIst: number;
}

export interface DispatchCounts {
  due: number;
  push: number;
  email: number;
}

type Prefs = Map<NotificationType, { push: boolean; email: boolean; timeMin: number | null }>;

async function prefsOf(userId: string): Promise<Prefs> {
  const rows = await prisma.notificationPref.findMany({
    where: { userId },
    select: { type: true, channel: true, enabled: true, timeMin: true },
  });
  const byKey = new Map(rows.map((r) => [`${r.type}:${r.channel}`, r]));
  const prefs: Prefs = new Map();
  // A row that isn't there yet counts as its default.
  for (const d of defaultPrefs() as PrefDto[]) {
    const row = byKey.get(`${d.type}:${d.channel}`) ?? d;
    const cur = prefs.get(d.type) ?? { push: false, email: false, timeMin: d.timeMin };
    if (d.channel === "PUSH") cur.push = row.enabled;
    else cur.email = row.enabled;
    if (row.timeMin !== null) cur.timeMin = row.timeMin;
    prefs.set(d.type, cur);
  }
  return prefs;
}

async function scheduled(
  userId: string,
  ctx: DispatchContext,
  prefs: Prefs,
  quiet: QuietHours,
): Promise<Notification[]> {
  const due: Notification[] = [];
  const at = (type: NotificationType) => {
    const p = prefs.get(type);
    return Boolean(
      p &&
      (p.push || p.email) &&
      p.timeMin !== null &&
      scheduledDue(p.timeMin, ctx.minutesIst, quiet),
    );
  };
  const userLevel = (type: NotificationType, slot = ctx.today): Notification => ({
    userId,
    type,
    refType: null,
    refId: userId,
    slot,
  });

  if (at("MORNING_BRIEF")) due.push(userLevel("MORNING_BRIEF"));

  if (at("EVENING_CHECKIN")) {
    const checkedIn = await prisma.healthLog.count({
      where: { userId, date: toDbDate(ctx.today) },
    });
    if (checkedIn === 0) due.push(userLevel("EVENING_CHECKIN"));
  }

  if (isSunday(ctx.today) && at("WEEKLY_REVIEW")) {
    const week = weekStart(ctx.today);
    const done = await prisma.review.count({
      where: { userId, weekStart: toDbDate(week), status: "FINAL" },
    });
    if (done === 0) due.push(userLevel("WEEKLY_REVIEW", week));
  }

  if (at("CHECKUP")) {
    const checkups = await listCheckups(userId);
    if (checkups.some((c) => c.nextDueOn && checkupDue(daysUntil(c.nextDueOn, ctx.today)))) {
      due.push(userLevel("CHECKUP"));
    }
  }

  if (at("KEY_DATE")) {
    const upcoming = await upcomingKeyDates(userId, 60, ctx.today);
    if (upcoming.some((u) => keyDateDue(u.daysAway, u.keyDate.leadDays))) {
      due.push(userLevel("KEY_DATE"));
    }
  }

  if (at("APPROVALS_WAITING")) {
    const before = new Date(ctx.now.getTime() - APPROVAL_WAIT_MS);
    const [actions, memories] = await Promise.all([
      prisma.aiAction.count({
        where: {
          userId,
          status: "PENDING",
          createdAt: { lt: before },
          expiresAt: { gt: ctx.now },
          NOT: { type: { startsWith: "planning." } },
        },
      }),
      prisma.aiMemory.count({
        where: { userId, status: "PENDING", createdAt: { lt: before }, expiresAt: { gt: ctx.now } },
      }),
    ]);
    if (actions + memories > 0) due.push(userLevel("APPROVALS_WAITING"));
  }
  return due;
}

/** Medicine reminders: each unrecorded dose, from its time for an hour, quiet hours or not. */
async function medicines(
  userId: string,
  ctx: DispatchContext,
  prefs: Prefs,
): Promise<Notification[]> {
  const p = prefs.get("MEDICATION");
  if (!p || (!p.push && !p.email)) return [];
  const doses = await dosesOn(userId, ctx.today);
  return doses
    .filter((d) => d.status === null && medicationDue(d.timeMin, ctx.minutesIst))
    .map((d) => ({
      userId,
      type: "MEDICATION" as const,
      refType: "medication",
      refId: `${d.medicationId}@${d.timeMin}`,
      slot: ctx.today,
    }));
}

export async function dueNotifications(
  userId: string,
  ctx: DispatchContext,
): Promise<Notification[]> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { quietStartMin: true, quietEndMin: true },
  });
  if (!user) return [];
  const prefs = await prefsOf(userId);
  const quiet = { startMin: user.quietStartMin, endMin: user.quietEndMin };
  return [
    ...(await scheduled(userId, ctx, prefs, quiet)),
    ...(await medicines(userId, ctx, prefs)),
  ];
}

export async function dispatchNotifications(
  userId: string,
  ctx: DispatchContext,
): Promise<DispatchCounts> {
  const counts: DispatchCounts = { due: 0, push: 0, email: 0 };
  const due = await dueNotifications(userId, ctx);
  if (due.length === 0) return counts;
  const [prefs, user] = await Promise.all([
    prefsOf(userId),
    prisma.user.findUnique({ where: { id: userId }, select: { email: true } }),
  ]);
  if (!user) return counts;
  for (const n of due) {
    counts.due += 1;
    const p = prefs.get(n.type)!;
    let pushed = false;
    if (p.push) {
      const push = await pushLogged(n, logKey(n.type, n.refId, n.slot, "PUSH"));
      pushed = push.reached;
      if (push.now) counts.push += 1;
    }
    // FR-NOT-05: email when it's on, or when push is on but didn't reach a device.
    if (p.email || (p.push && !pushed)) {
      const email = await emailLogged(n, logKey(n.type, n.refId, n.slot, "EMAIL"), user.email);
      if (email.now) counts.email += 1;
    }
  }
  return counts;
}
