import "server-only";
import { prisma } from "@/lib/db";
import { addDays, fromDbDate, istDayRange, toDbDate, todayIst } from "@/lib/dates";
import { nextOccurrence, reachOutStatus } from "@/lib/relations";
import { listGoals } from "@/server/goals/service";
import { habitStatuses } from "@/server/habits/service";
import { lastContactDays } from "@/server/relations/service";
import { BUSINESS_DETECTORS } from "./business-detectors";
import { DECISION_DETECTORS } from "./decision-detectors";
import { FINANCE_DETECTORS } from "./finance-detectors";
import { HEALTH_DETECTORS } from "./health-detectors";
import {
  STALE_GOAL_DAYS,
  STALE_GOAL_LIMIT,
  STREAK_CHECK_FROM_MINUTES,
  brokenStreakRule,
  emptyPlanRule,
  eveningCloseoutRule,
  focusCountRule,
  focusEndedRule,
  goalCriteriaMetRule,
  inboxWaitingRule,
  keyDateRule,
  examDateRule,
  outOfTouchRule,
  overdueTasksRule,
  reviewDueRule,
  staleGoalRule,
  visionDateRule,
  voucherExpiryRule,
  type DetectorContext,
  type NudgeDraft,
} from "./rules";

/**
 * Detector registry (PRD §8.6, DATABASE §3 `nudges.kind`). A detector loads
 * the few rows its rule needs (read-only, indexed) and returns drafts; the
 * runner in ./service.ts stores them. Later phases add detectors here as their
 * modules are rebuilt.
 */
export interface Detector {
  kind: string;
  run(ctx: DetectorContext): Promise<NudgeDraft[]>;
}

const staleGoal: Detector = {
  kind: "stale_goal",
  async run(ctx) {
    const cutoff = istDayRange(addDays(ctx.today, -(STALE_GOAL_DAYS - 1))).start;
    const goals = await prisma.goal.findMany({
      where: { userId: ctx.userId, archivedAt: null, completedAt: null, updatedAt: { lt: cutoff } },
      orderBy: { updatedAt: "asc" },
      take: STALE_GOAL_LIMIT,
      select: { id: true, title: true, updatedAt: true },
    });
    if (goals.length === 0) return [];
    // Linked measures are calculated; the stored progress can be old.
    const progressOf = new Map((await listGoals(ctx.userId)).map((g) => [g.id, g.progress]));
    return staleGoalRule(
      goals.map((g) => ({
        id: g.id,
        title: g.title,
        progress: progressOf.get(g.id) ?? 0,
        lastChangedOn: todayIst(g.updatedAt),
      })),
      ctx,
    );
  },
};

const goalCriteriaMet: Detector = {
  kind: "goal_criteria_met",
  async run(ctx) {
    const goals = await prisma.goal.findMany({
      where: { userId: ctx.userId, archivedAt: null, completedAt: null, criteria: { some: {} } },
      select: { id: true, title: true, criteria: { select: { metAt: true } } },
    });
    return goalCriteriaMetRule(
      goals.map((g) => ({
        id: g.id,
        title: g.title,
        met: g.criteria.filter((c) => c.metAt !== null).length,
        total: g.criteria.length,
      })),
      ctx,
    );
  },
};

const brokenStreak: Detector = {
  kind: "broken_streak",
  async run(ctx) {
    if (ctx.minutesIst < STREAK_CHECK_FROM_MINUTES) return [];
    const statuses = await habitStatuses(ctx.userId, { today: ctx.today });
    return brokenStreakRule(
      statuses.map((s) => ({
        id: s.habit.id,
        title: s.habit.title,
        streak: s.before,
        doneToday: s.doneToday,
        dueToday: s.dueToday,
      })),
      ctx,
    );
  },
};
const overdueTasks: Detector = {
  kind: "overdue_tasks",
  async run(ctx) {
    const count = await prisma.task.count({
      where: {
        userId: ctx.userId,
        completedAt: null,
        dueDate: { lt: toDbDate(ctx.today) },
        priority: { in: ["P1", "P2"] },
      },
    });
    return overdueTasksRule(count, ctx);
  },
};

const emptyPlan: Detector = {
  kind: "empty_plan",
  async run(ctx) {
    const entry = await prisma.dailyEntry.findUnique({
      where: { userId_date: { userId: ctx.userId, date: toDbDate(ctx.today) } },
      select: { dayStartedAt: true },
    });
    return emptyPlanRule({ started: !!entry?.dayStartedAt }, ctx);
  },
};
async function relationshipsPillarId(userId: string): Promise<string | null> {
  const pillar = await prisma.pillar.findFirst({
    where: { userId, key: "RELATIONSHIPS" },
    select: { id: true },
  });
  return pillar?.id ?? null;
}

const keyDate: Detector = {
  kind: "key_date",
  async run(ctx) {
    const [rows, pillarId] = await Promise.all([
      prisma.keyDate.findMany({
        where: { userId: ctx.userId },
        select: {
          id: true,
          title: true,
          personId: true,
          date: true,
          repeatsYearly: true,
          leadDays: true,
        },
      }),
      relationshipsPillarId(ctx.userId),
    ]);
    return keyDateRule(
      rows.map((k) => ({
        ...k,
        nextOccurrence: nextOccurrence(fromDbDate(k.date), k.repeatsYearly, ctx.today),
      })),
      ctx,
      pillarId,
    );
  },
};

const outOfTouch: Detector = {
  kind: "out_of_touch",
  async run(ctx) {
    const [people, last, pillarId] = await Promise.all([
      prisma.person.findMany({
        where: { userId: ctx.userId, archivedAt: null, contactEveryDays: { not: null } },
        select: { id: true, name: true, contactEveryDays: true, createdAt: true },
      }),
      lastContactDays(ctx.userId),
      relationshipsPillarId(ctx.userId),
    ]);
    return outOfTouchRule(
      people.map((p) => {
        const lastContactOn = last.get(p.id) ?? null;
        const { daysSince } = reachOutStatus(
          { contactEveryDays: p.contactEveryDays, archived: false, addedOn: todayIst(p.createdAt) },
          lastContactOn,
          ctx.today,
        );
        return {
          id: p.id,
          name: p.name,
          contactEveryDays: p.contactEveryDays as number,
          daysSince,
          hasContact: lastContactOn !== null,
        };
      }),
      ctx,
      pillarId,
    );
  },
};

const focusCount: Detector = {
  kind: "focus_count",
  async run(ctx) {
    const [focus, active] = await Promise.all([
      prisma.project.count({ where: { userId: ctx.userId, stage: "FOCUS" } }),
      prisma.project.count({
        where: { userId: ctx.userId, stage: { in: ["FOCUS", "LIVE", "IDEA"] } },
      }),
    ]);
    return focusCountRule(focus, active, ctx);
  },
};

const focusEnded: Detector = {
  kind: "focus_ended",
  async run(ctx) {
    const focus = await prisma.focus.findFirst({
      where: { userId: ctx.userId, status: "ACTIVE" },
      select: { id: true, endDate: true },
    });
    return focusEndedRule(focus ? { id: focus.id, endDate: fromDbDate(focus.endDate) } : null, ctx);
  },
};

const visionDate: Detector = {
  kind: "vision_date",
  async run(ctx) {
    const visions = await prisma.vision.findMany({
      where: { userId: ctx.userId, archivedAt: null, targetDate: { not: null } },
      select: { id: true, targetDate: true },
    });
    return visionDateRule(
      visions.map((v) => ({
        id: v.id,
        targetDate: v.targetDate ? fromDbDate(v.targetDate) : null,
      })),
      ctx,
    );
  },
};

/** Open (active or paused, unarchived) learning items with `field` set from today on. */
async function learningDates(ctx: DetectorContext, field: "examDate" | "voucherExpiresOn") {
  const items = await prisma.learningItem.findMany({
    where: {
      userId: ctx.userId,
      archivedAt: null,
      status: { in: ["ACTIVE", "PAUSED"] },
      [field]: { gte: toDbDate(ctx.today) },
    },
    select: { id: true, title: true, pillarId: true, examDate: true, voucherExpiresOn: true },
  });
  return items.map((i) => ({
    id: i.id,
    title: i.title,
    pillarId: i.pillarId,
    date: fromDbDate(i[field] as Date),
  }));
}

const voucherExpiry: Detector = {
  kind: "voucher_expiry",
  async run(ctx) {
    return voucherExpiryRule(await learningDates(ctx, "voucherExpiresOn"), ctx);
  },
};

const examDate: Detector = {
  kind: "exam_date",
  async run(ctx) {
    return examDateRule(await learningDates(ctx, "examDate"), ctx);
  },
};
const inboxWaiting: Detector = {
  kind: "inbox_waiting",
  async run(ctx) {
    const [count, oldest] = await Promise.all([
      prisma.inboxItem.count({ where: { userId: ctx.userId, state: "NEW" } }),
      prisma.inboxItem.findFirst({
        where: { userId: ctx.userId, state: "NEW" },
        orderBy: { createdAt: "asc" },
        select: { createdAt: true },
      }),
    ]);
    return inboxWaitingRule({ count, oldestOn: oldest ? todayIst(oldest.createdAt) : null }, ctx);
  },
};

const reviewDue: Detector = {
  kind: "review_due",
  async run(ctx) {
    const last = await prisma.review.findFirst({
      where: { userId: ctx.userId, status: "FINAL" },
      orderBy: { finalisedAt: "desc" },
      select: { finalisedAt: true },
    });
    return reviewDueRule(last?.finalisedAt ? todayIst(last.finalisedAt) : null, ctx);
  },
};

const eveningCloseout: Detector = {
  kind: "evening_closeout",
  async run(ctx) {
    const entry = await prisma.dailyEntry.findUnique({
      where: { userId_date: { userId: ctx.userId, date: toDbDate(ctx.today) } },
      select: { oneThing: true, oneThingDoneAt: true, did: true },
    });
    return eveningCloseoutRule(
      entry
        ? { oneThing: entry.oneThing, oneThingDone: !!entry.oneThingDoneAt, did: entry.did }
        : null,
      ctx,
    );
  },
};

export const DETECTORS: readonly Detector[] = [
  staleGoal,
  goalCriteriaMet,
  brokenStreak,
  overdueTasks,
  emptyPlan,
  focusCount,
  focusEnded,
  visionDate,
  keyDate,
  outOfTouch,
  voucherExpiry,
  examDate,
  inboxWaiting,
  reviewDue,
  eveningCloseout,
  ...DECISION_DETECTORS,
  ...FINANCE_DETECTORS,
  ...BUSINESS_DETECTORS,
  ...HEALTH_DETECTORS,
];
