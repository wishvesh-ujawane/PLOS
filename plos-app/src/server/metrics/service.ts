import "server-only";
import { addDays, fromDbDate, istDayRange, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import {
  businessKpisMetric,
  dayWeeks,
  evaluationWindow,
  everyWeek,
  financeTotalsMetric,
  keyDateRemindersMetric,
  outsideMetric,
  pillarCoverageMetric,
  plannerDuplicatesMetric,
  ratioMetric,
  reimportMetric,
  reviewsMetric,
  weeksOutOfEight,
  type EvaluationWindow,
  type Metric,
} from "./rules";

/**
 * Settings → Success metrics (PRD §16, IMPLEMENTATION-PLAN 14.8): the 8-week
 * evaluation from the day the account was created. Counts and dates only.
 */
export interface SuccessMetrics {
  window: EvaluationWindow;
  metrics: Metric[];
}

const daySet = (rows: ReadonlyArray<{ date: Date }>) =>
  new Set(rows.map((r) => fromDbDate(r.date)));

export async function getSuccessMetrics(userId: string, now = new Date()): Promise<SuccessMetrics> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { createdAt: true },
  });
  const w = evaluationWindow(todayIst(user.createdAt), todayIst(now));
  const last = w.finished ? w.end : w.today;
  const dates = { gte: toDbDate(w.start), lte: toDbDate(last) };
  const instants = { gte: istDayRange(w.start).start, lt: istDayRange(last).end };
  // Key-date reminders go out up to 14 days ahead of a date in the window.
  const reminderFrom = istDayRange(addDays(w.start, -14)).start;

  const [
    boardDays,
    checkinDays,
    planningDays,
    workoutDays,
    reviews,
    suggestedEntries,
    tier1,
    memories,
    pillars,
    csvBatches,
    snapshots,
    businesses,
    keyDates,
    keyDateLogs,
  ] = await Promise.all([
    prisma.dailyEntry.findMany({
      where: { userId, date: dates, boardOpenedAt: { not: null } },
      select: { date: true },
    }),
    prisma.healthLog.findMany({
      where: { userId, date: dates },
      select: { date: true },
      distinct: ["date"],
    }),
    prisma.timeBlock.findMany({
      where: { userId, date: dates, doneAt: { not: null } },
      select: { date: true },
      distinct: ["date"],
    }),
    prisma.healthLog.findMany({
      where: { userId, date: dates, metric: "WORKOUT_MIN", value: { gt: 0 } },
      select: { date: true },
      distinct: ["date"],
    }),
    prisma.review.findMany({
      where: { userId, status: "FINAL", weekStart: { gte: toDbDate(addDays(w.start, -6)) } },
      select: { weekStart: true },
    }),
    // Today's suggestions are still open; they're judged from tomorrow.
    prisma.dailyEntry.findMany({
      where: {
        userId,
        date: { gte: dates.gte, lte: toDbDate(w.finished ? last : addDays(w.today, -1)) },
      },
      select: { suggestedTaskIds: true },
    }),
    prisma.aiAction.groupBy({
      by: ["status"],
      where: { userId, tier: 1, status: { in: ["APPLIED", "UNDONE"] }, createdAt: instants },
      _count: { _all: true },
    }),
    prisma.aiMemory.groupBy({
      by: ["status"],
      where: { userId, decidedAt: instants },
      _count: { _all: true },
    }),
    prisma.pillar.findMany({
      where: { userId },
      orderBy: { sortOrder: "asc" },
      select: {
        key: true,
        name: true,
        _count: {
          select: {
            goals: { where: { archivedAt: null, completedAt: null } },
            habits: { where: { archivedAt: null } },
          },
        },
      },
    }),
    prisma.importBatch.findMany({
      where: { userId, source: "FINANCE_CLARITY_CSV", status: "APPLIED" },
      select: { id: true, contentHash: true, appliedAt: true, newCount: true, totals: true },
    }),
    prisma.plannerSnapshot.findMany({
      where: { userId },
      select: { contentHash: true, createdAt: true },
    }),
    prisma.business.findMany({
      where: { userId, status: "ACTIVE", archivedAt: null },
      select: { id: true, createdAt: true },
    }),
    prisma.keyDate.findMany({
      where: { userId },
      select: { date: true, repeatsYearly: true, leadDays: true, createdAt: true },
    }),
    prisma.notificationLog.findMany({
      where: { userId, type: "KEY_DATE", status: "SENT", sentAt: { gte: reminderFrom } },
      select: { sentAt: true },
    }),
  ]);

  const suggested = [...new Set(suggestedEntries.flatMap((e) => e.suggestedTaskIds))];
  const [completed, kpiEntries, storedTotals] = await Promise.all([
    suggested.length === 0
      ? 0
      : prisma.task.count({ where: { userId, id: { in: suggested }, completedAt: { not: null } } }),
    businesses.length === 0
      ? []
      : prisma.kpiEntry.findMany({
          where: {
            userId,
            weekStart: { gte: toDbDate(addDays(w.start, -6)) },
            kpi: { businessId: { in: businesses.map((b) => b.id) } },
          },
          select: { weekStart: true, kpi: { select: { businessId: true } } },
        }),
    prisma.financeTransaction.groupBy({
      by: ["importBatchId"],
      where: { userId, importBatchId: { in: csvBatches.map((b) => b.id) } },
      _sum: { amount: true },
    }),
  ]);

  const count = (rows: ReadonlyArray<{ status: string; _count: { _all: number } }>, s: string) =>
    rows.find((r) => r.status === s)?._count._all ?? 0;
  const applied = csvBatches.filter((b): b is typeof b & { appliedAt: Date } => !!b.appliedAt);
  const inWindow = applied.filter((b) => {
    const on = todayIst(b.appliedAt);
    return on >= w.start && on <= last;
  });
  const storedByBatch = new Map(
    storedTotals.map((t) => [t.importBatchId, t._sum.amount?.toString() ?? null]),
  );

  // A memory the owner approved and later replaced was still approved.
  const approvedMemories = count(memories, "ACTIVE") + count(memories, "SUPERSEDED");

  const metrics: Metric[] = [
    everyWeek("board_days", dayWeeks(w, daySet(boardDays)), 6),
    everyWeek("checkins", dayWeeks(w, daySet(checkinDays)), 5),
    reviewsMetric(w, new Set(reviews.map((r) => fromDbDate(r.weekStart)))),
    ratioMetric("ai_suggestions", completed, suggested.length, { atLeast: 0.6 }),
    ratioMetric(
      "tier1_undone",
      count(tier1, "UNDONE"),
      count(tier1, "APPLIED") + count(tier1, "UNDONE"),
      {
        atMost: 0.15,
      },
    ),
    ratioMetric(
      "memories_approved",
      approvedMemories,
      approvedMemories + count(memories, "REJECTED"),
      { atLeast: 0.7 },
    ),
    pillarCoverageMetric(
      pillars.map((p) => ({ name: p.name, covered: p._count.goals + p._count.habits > 0 })),
    ),
    financeTotalsMetric(
      inWindow.map((b) => ({
        fileTotal: Object.values((b.totals ?? {}) as Record<string, string>),
        storedTotal: storedByBatch.get(b.id) ?? null,
      })),
    ),
    reimportMetric(
      w,
      applied.map((b) => ({
        contentHash: b.contentHash,
        appliedOn: todayIst(b.appliedAt),
        appliedAt: b.appliedAt.toISOString(),
        newCount: b.newCount,
      })),
    ),
    businessKpisMetric(
      w,
      businesses.map((b) => ({ id: b.id, createdOn: todayIst(b.createdAt) })),
      new Set(kpiEntries.map((e) => `${e.kpi.businessId}:${fromDbDate(e.weekStart)}`)),
    ),
    weeksOutOfEight("workouts", dayWeeks(w, daySet(workoutDays)), 3, 6),
    keyDateRemindersMetric(
      w,
      keyDates.map((k) => ({
        date: fromDbDate(k.date),
        repeatsYearly: k.repeatsYearly,
        leadDays: k.leadDays,
        createdOn: todayIst(k.createdAt),
      })),
      new Set(keyDateLogs.flatMap((l) => (l.sentAt ? [todayIst(l.sentAt)] : []))),
    ),
    outsideMetric("board_speed"),
    outsideMetric("privacy"),
    outsideMetric("regressions"),
    everyWeek("planning_days", dayWeeks(w, daySet(planningDays)), 5),
    plannerDuplicatesMetric(
      w,
      snapshots.map((s) => ({
        contentHash: s.contentHash,
        createdOn: todayIst(s.createdAt),
        createdAt: s.createdAt.toISOString(),
      })),
    ),
  ];
  return { window: w, metrics };
}
