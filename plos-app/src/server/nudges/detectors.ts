import "server-only";
import { prisma } from "@/lib/db";
import { addDays, fromDbDate, istDayRange, toDbDate, todayIst } from "@/lib/dates";
import { nextOccurrence, reachOutStatus } from "@/lib/relations";
import { lastContactDays } from "@/server/relations/service";
import {
  STALE_GOAL_DAYS,
  STALE_GOAL_LIMIT,
  STREAK_CHECK_FROM_MINUTES,
  brokenStreakRule,
  emptyPlanRule,
  focusCountRule,
  keyDateRule,
  outOfTouchRule,
  overdueTasksRule,
  staleGoalRule,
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

const STREAK_LOOKBACK_DAYS = 60;

const staleGoal: Detector = {
  kind: "stale_goal",
  async run(ctx) {
    const cutoff = istDayRange(addDays(ctx.today, -(STALE_GOAL_DAYS - 1))).start;
    const goals = await prisma.goal.findMany({
      where: { userId: ctx.userId, archivedAt: null, completedAt: null, updatedAt: { lt: cutoff } },
      orderBy: { updatedAt: "asc" },
      take: STALE_GOAL_LIMIT,
      select: { id: true, title: true, progress: true, updatedAt: true },
    });
    return staleGoalRule(
      goals.map((g) => ({ ...g, lastChangedOn: todayIst(g.updatedAt) })),
      ctx,
    );
  },
};

const brokenStreak: Detector = {
  kind: "broken_streak",
  async run(ctx) {
    if (ctx.minutesIst < STREAK_CHECK_FROM_MINUTES) return [];
    const habits = await prisma.habit.findMany({
      where: { userId: ctx.userId, archivedAt: null },
      select: {
        id: true,
        title: true,
        logs: {
          where: {
            completed: true,
            date: { gte: toDbDate(addDays(ctx.today, -STREAK_LOOKBACK_DAYS)) },
          },
          select: { date: true },
        },
      },
    });
    return brokenStreakRule(
      habits.map((h) => ({
        id: h.id,
        title: h.title,
        doneDays: h.logs.map((l) => fromDbDate(l.date)),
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
    const date = toDbDate(ctx.today);
    const [plan, blockCount] = await Promise.all([
      prisma.dailyPlan.findUnique({
        where: { userId_date: { userId: ctx.userId, date } },
        select: { topPriorities: true },
      }),
      prisma.timeBlock.count({ where: { userId: ctx.userId, date } }),
    ]);
    const priorityCount = Array.isArray(plan?.topPriorities) ? plan.topPriorities.length : 0;
    return emptyPlanRule({ priorityCount, blockCount }, ctx);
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

export const DETECTORS: readonly Detector[] = [
  staleGoal,
  brokenStreak,
  overdueTasks,
  emptyPlan,
  focusCount,
  keyDate,
  outOfTouch,
];
