import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { addDays, fromDbDate, istDayRange, istMinutes, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { runAfterResponse } from "@/lib/http";
import { freeSegments } from "@/lib/planning";
import { isAiConfigured } from "@/server/ai/gateway";
import { nextOccurrence } from "@/lib/relations";
import { listGoals } from "@/server/goals/service";
import { toPlanBlock } from "@/server/planning/service";
import { carryWording, wordRanking } from "./ai";
import { DO_NOW_LIMIT, rank, type Candidate, type RankedItem } from "./rules";
import { rankedItemsSchema } from "./schema";

/**
 * Gathers ranking candidates from the modules, ranks them (./rules.ts) and
 * stores the day's list in `daily_rankings` (DATABASE §9.6). The stored list
 * is reused until module data changes, so the Board stays one cheap read.
 */
const NEGLECT_DAYS = 7;
const LOW_SCORE = 4;
const KEY_DATE_DAYS = 14;
const TASK_HORIZON_DAYS = 7;
const MAX_TASKS = 100;
/** Older than this, the list is worked out again even if no change was seen (free time moves on). */
const MAX_AGE_MS = 60 * 60 * 1000;
/** Nudges that are summaries or already have their own candidate kind. */
const NUDGE_KINDS_SKIPPED = new Set(["empty_plan", "key_date", "overdue_tasks", "focus_count"]);

export interface DayRanking {
  date: string;
  doNow: RankedItem[];
  today: RankedItem[];
  computedAt: string;
}

async function gather(userId: string, date: string, now: Date) {
  const day = toDbDate(date);
  const since = istDayRange(addDays(date, -(NEGLECT_DAYS - 1))).start;
  const [pillars, tasks, goals, keyDates, nudges, feedback, blocks, doneTasks, habitLogs] =
    await Promise.all([
      prisma.pillar.findMany({ where: { userId }, select: { id: true, key: true, score: true } }),
      prisma.task.findMany({
        where: {
          userId,
          completedAt: null,
          OR: [
            { dueDate: { lte: toDbDate(addDays(date, TASK_HORIZON_DAYS)) } },
            { plannedFor: day },
            // A plan for a past day has lapsed: the task counts as unplanned again.
            {
              dueDate: null,
              priority: { in: ["P1", "P2"] },
              OR: [{ plannedFor: null }, { plannedFor: { lt: day } }],
            },
          ],
        },
        orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { priority: "asc" }, { id: "asc" }],
        take: MAX_TASKS,
        select: {
          id: true,
          title: true,
          pillarId: true,
          priority: true,
          dueDate: true,
          plannedFor: true,
          estimateMin: true,
          goalId: true,
          subtasks: {
            where: { completedAt: null },
            orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
            take: 1,
            select: { title: true },
          },
        },
      }),
      listGoals(userId),
      prisma.keyDate.findMany({
        where: { userId },
        select: { id: true, title: true, date: true, repeatsYearly: true, personId: true },
      }),
      prisma.nudge.findMany({
        where: {
          userId,
          dismissedAt: null,
          actedAt: null,
          expiresAt: { gt: now },
          linkUrl: { not: null },
        },
        select: {
          id: true,
          kind: true,
          title: true,
          body: true,
          severity: true,
          pillarId: true,
          linkUrl: true,
          entityType: true,
          entityId: true,
        },
      }),
      prisma.rankingFeedback.findMany({
        where: { userId, untilDate: { gt: day } },
        select: { candidateKey: true, kind: true, untilDate: true },
      }),
      date === todayIst(now)
        ? prisma.timeBlock.findMany({ where: { userId, date: day } })
        : Promise.resolve([]),
      prisma.task.findMany({
        where: { userId, completedAt: { gte: since }, pillarId: { not: null } },
        select: { pillarId: true },
        distinct: ["pillarId"],
      }),
      prisma.habitLog.findMany({
        where: { userId, date: { gte: toDbDate(addDays(date, -(NEGLECT_DAYS - 1))) } },
        select: { habit: { select: { pillarId: true } } },
      }),
    ]);

  const keyOf = new Map(pillars.map((p) => [p.id, p.key as string]));
  const pillarKey = (id: string | null) => (id ? (keyOf.get(id) ?? null) : null);
  const active = new Set<string>([
    ...doneTasks.map((t) => t.pillarId!),
    ...habitLogs.map((l) => l.habit.pillarId).filter((id): id is string => !!id),
  ]);
  const neglected = new Set(
    pillars
      .filter((p) => (p.score !== null && p.score <= LOW_SCORE) || !active.has(p.id))
      .map((p) => p.key as string),
  );

  const candidates: Candidate[] = [
    ...tasks.map((t): Candidate => ({
      key: `task:${t.id}`,
      kind: "TASK",
      refId: t.id,
      title: t.title,
      pillarKey: pillarKey(t.pillarId),
      priority: t.priority,
      dueDate: t.dueDate ? fromDbDate(t.dueDate) : null,
      plannedFor: t.plannedFor ? fromDbDate(t.plannedFor) : null,
      effortMin: t.estimateMin,
      goalLinked: t.goalId !== null,
      firstSubtask: t.subtasks[0]?.title ?? null,
      linkUrl: "/tasks",
    })),
    ...goals
      .filter((g) => g.status === "AT_RISK" || g.status === "OFF_TRACK")
      .map((g): Candidate => ({
        key: `goal-gap:${g.id}`,
        kind: "GOAL_GAP",
        refId: g.id,
        title: g.title,
        pillarKey: pillarKey(g.pillarId),
        goalStatus: g.status as "AT_RISK" | "OFF_TRACK",
        effortMin: 15,
        linkUrl: "/goals",
      })),
    ...keyDates.flatMap((k): Candidate[] => {
      const next = nextOccurrence(fromDbDate(k.date), k.repeatsYearly, date);
      if (!next) return [];
      const daysAway = Math.round(
        (toDbDate(next).getTime() - day.getTime()) / (24 * 60 * 60 * 1000),
      );
      if (daysAway > KEY_DATE_DAYS) return [];
      return [
        {
          key: `key-date:${k.id}:${next}`,
          kind: "KEY_DATE",
          refId: k.id,
          title: k.title,
          pillarKey: "RELATIONSHIPS",
          daysAway,
          effortMin: 15,
          linkUrl: k.personId ? `/relations/${k.personId}` : "/relations",
        },
      ];
    }),
    ...nudges
      .filter((n) => !NUDGE_KINDS_SKIPPED.has(n.kind))
      .map((n): Candidate => ({
        key: `nudge:${n.id}`,
        kind: "NUDGE",
        refId: n.id,
        title: n.title,
        pillarKey: pillarKey(n.pillarId),
        entity: n.entityType && n.entityId ? { type: n.entityType, id: n.entityId } : null,
        severity: n.severity,
        hint: n.body,
        effortMin: 10,
        linkUrl: n.linkUrl,
      })),
  ];

  const plan = blocks.map(toPlanBlock);
  const next = plan.length > 0 ? freeSegments(plan, istMinutes(now))[0] : undefined;
  return {
    candidates,
    ctx: {
      today: date,
      neglected,
      nextFreeMinutes: next ? next.endMin - next.startMin : null,
      feedback: feedback.map((f) => ({ ...f, untilDate: fromDbDate(f.untilDate) })),
    },
  };
}

function toDayRanking(date: string, items: RankedItem[], computedAt: Date): DayRanking {
  return {
    date,
    doNow: items.slice(0, DO_NOW_LIMIT),
    today: items.slice(DO_NOW_LIMIT),
    computedAt: computedAt.toISOString(),
  };
}

/** Computes and stores the day's ranking (repeat-safe: one row per user and day). */
export async function computeRanking(
  userId: string,
  date: string,
  now = new Date(),
): Promise<DayRanking> {
  const key = { userId_date: { userId, date: toDbDate(date) } };
  const [{ candidates, ctx }, previous] = await Promise.all([
    gather(userId, date, now),
    prisma.dailyRanking.findUnique({ where: key, select: { items: true } }),
  ]);
  const ranking = rank(candidates, ctx);
  // Items that didn't change keep the AI's wording (ARCHITECTURE §9.7).
  const before = rankedItemsSchema.safeParse(previous?.items);
  const items = carryWording(
    [...ranking.doNow, ...ranking.today],
    before.success ? before.data : [],
  );
  const data = { items: items as unknown as Prisma.InputJsonValue, computedAt: now };
  await prisma.dailyRanking.upsert({
    where: key,
    create: { userId, date: toDbDate(date), ...data },
    update: data,
  });
  return toDayRanking(date, items, now);
}

/** When module data changed after the stored ranking was computed, it's recomputed. */
async function changedSince(userId: string, since: Date): Promise<boolean> {
  const after = { gt: since };
  const counts = await Promise.all([
    prisma.task.count({ where: { userId, updatedAt: after } }),
    prisma.goal.count({ where: { userId, updatedAt: after } }),
    prisma.nudge.count({ where: { userId, updatedAt: after } }),
    prisma.keyDate.count({ where: { userId, updatedAt: after } }),
    prisma.habitLog.count({ where: { userId, createdAt: after } }),
    prisma.rankingFeedback.count({ where: { userId, createdAt: after } }),
    prisma.timeBlock.count({ where: { userId, updatedAt: after } }),
    prisma.pillar.count({ where: { userId, updatedAt: after } }),
  ]);
  return counts.some((n) => n > 0);
}

/**
 * Whether everything in the stored list still exists and is still open. A
 * deleted row leaves no trace for `changedSince` to find.
 */
async function allStillOpen(userId: string, items: RankedItem[], now: Date): Promise<boolean> {
  const idsOf = (kind: RankedItem["kind"]) => [
    ...new Set(items.filter((i) => i.kind === kind).map((i) => i.refId)),
  ];
  const [tasks, goals, keyDates, nudges] = [
    idsOf("TASK"),
    idsOf("GOAL_GAP"),
    idsOf("KEY_DATE"),
    idsOf("NUDGE"),
  ];
  const [openTasks, openGoals, liveKeyDates, openNudges] = await Promise.all([
    prisma.task.count({ where: { userId, id: { in: tasks }, completedAt: null } }),
    prisma.goal.count({
      where: { userId, id: { in: goals }, completedAt: null, archivedAt: null },
    }),
    prisma.keyDate.count({ where: { userId, id: { in: keyDates } } }),
    prisma.nudge.count({
      where: {
        userId,
        id: { in: nudges },
        dismissedAt: null,
        actedAt: null,
        expiresAt: { gt: now },
      },
    }),
  ]);
  return (
    openTasks === tasks.length &&
    openGoals === goals.length &&
    liveKeyDates === keyDates.length &&
    openNudges === nudges.length
  );
}

/** The stored ranking for the day, recomputed if missing, out of date or listing something gone. */
export async function getRanking(
  userId: string,
  date: string,
  now = new Date(),
): Promise<DayRanking> {
  const stored = await prisma.dailyRanking.findUnique({
    where: { userId_date: { userId, date: toDbDate(date) } },
  });
  const fresh = stored && now.getTime() - stored.computedAt.getTime() <= MAX_AGE_MS;
  if (fresh && !(await changedSince(userId, stored.computedAt))) {
    const items = rankedItemsSchema.safeParse(stored.items);
    if (items.success && (await allStillOpen(userId, items.data, now))) {
      return toDayRanking(date, items.data, stored.computedAt);
    }
  }
  const ranking = await computeRanking(userId, date, now);
  // New items get AI wording after the response; this read never waits for it.
  if (
    isAiConfigured() &&
    [...ranking.doNow, ...ranking.today].some((i) => i.reasonSource === "RULE")
  ) {
    await runAfterResponse(async () => {
      await wordRanking(userId, date);
    });
  }
  return ranking;
}
