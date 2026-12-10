import "server-only";
import { addDays, fromDbDate, istDayRange, toDbDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { SLEEP_TARGET_HOURS } from "@/lib/health";
import type { Detector } from "./detectors";
import {
  checkupDueRule,
  doseMissedRule,
  lowSleepRule,
  noCheckInRule,
  noWorkoutRule,
} from "./health-rules";
import type { DetectorContext } from "./rules";

/**
 * Health detectors (PRD §8.6 Health). They read the owner's own logs; the
 * rules in ./health-rules.ts decide.
 */
const WORKOUT_LOOKBACK_DAYS = 60;

async function withPillar<T>(
  ctx: DetectorContext,
  run: (c: DetectorContext & { pillarId: string | null }) => Promise<T[]>,
): Promise<T[]> {
  const pillar = await prisma.pillar.findFirst({
    where: { userId: ctx.userId, key: "HEALTH" },
    select: { id: true },
  });
  return run({ ...ctx, pillarId: pillar?.id ?? null });
}

const noCheckIn: Detector = {
  kind: "health_no_checkin",
  run: (ctx) =>
    withPillar(ctx, async (c) => {
      const last = await prisma.healthLog.findFirst({
        where: { userId: ctx.userId, source: "MANUAL", date: { lte: toDbDate(ctx.today) } },
        orderBy: { date: "desc" },
        select: { date: true },
      });
      return noCheckInRule(last ? fromDbDate(last.date) : null, c);
    }),
};

const noWorkout: Detector = {
  kind: "health_no_workout",
  run: (ctx) =>
    withPillar(ctx, async (c) => {
      const last = await prisma.healthLog.findFirst({
        where: {
          userId: ctx.userId,
          metric: "WORKOUT_MIN",
          value: { gt: 0 },
          date: {
            gte: toDbDate(addDays(ctx.today, -WORKOUT_LOOKBACK_DAYS)),
            lte: toDbDate(ctx.today),
          },
        },
        orderBy: { date: "desc" },
        select: { date: true },
      });
      return noWorkoutRule(last ? fromDbDate(last.date) : null, c);
    }),
};

const lowSleep: Detector = {
  kind: "health_low_sleep",
  run: (ctx) =>
    withPillar(ctx, async (c) => {
      const nights = await prisma.healthLog.findMany({
        where: {
          userId: ctx.userId,
          metric: "SLEEP_HOURS",
          date: { gte: toDbDate(addDays(ctx.today, -6)), lte: toDbDate(ctx.today) },
        },
        select: { value: true },
      });
      return lowSleepRule(
        nights.map((n) => n.value.toNumber()),
        SLEEP_TARGET_HOURS,
        c,
      );
    }),
};

const doseMissed: Detector = {
  kind: "dose_missed",
  run: (ctx) =>
    withPillar(ctx, async (c) => {
      const missed = await prisma.medicationDose.count({
        where: {
          userId: ctx.userId,
          status: "MISSED",
          scheduledFor: { gte: istDayRange(addDays(ctx.today, -1)).start, lte: ctx.now },
        },
      });
      return doseMissedRule(missed, c);
    }),
};

const checkupDue: Detector = {
  kind: "checkup_due",
  run: (ctx) =>
    withPillar(ctx, async (c) => {
      const due = await prisma.checkup.findMany({
        where: { userId: ctx.userId, nextDueOn: { lte: toDbDate(addDays(ctx.today, 14)) } },
        select: { id: true, type: true, nextDueOn: true },
      });
      return checkupDueRule(
        due.map((d) => ({ id: d.id, type: d.type, nextDueOn: fromDbDate(d.nextDueOn!) })),
        c,
      );
    }),
};

export const HEALTH_DETECTORS: readonly Detector[] = [
  noCheckIn,
  noWorkout,
  lowSleep,
  doseMissed,
  checkupDue,
];
