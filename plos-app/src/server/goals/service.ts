import "server-only";
import type { Goal, GoalCriterion, HealthMetric } from "@/generated/prisma/client";
import { fromDbDate, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import {
  goalStatus,
  healthProgress,
  manualProgress,
  valueProgress,
  type GoalMeasure,
  type GoalStatus,
} from "@/lib/goals";
import type { GoalCreateInput, GoalUpdateInput } from "@/lib/validations/goal";
import { assertSaved, atVersion } from "@/lib/versions";
import { kpiValues } from "@/server/businesses/kpis";
import { metricValues } from "@/server/health/service";
import { plannerGoalValues, type PlannerGoalValue } from "@/server/finance/service";
import { habitStatuses } from "@/server/habits/service";
import { removeLinks } from "@/server/links/remove";

/**
 * Goals (PRD FR-GOL-01..02, API §7.6). Manual goals take a progress value or
 * current/target values; habit-streak goals are measured from the habit's
 * streak; planner goals from the latest planner snapshot (saved vs target); KPI goals from the
 * KPI's latest weekly value. Every id is looked up with the owner (API §2.2).
 */
const GOAL_NOT_FOUND = "This goal doesn't exist.";

export interface GoalDto {
  id: string;
  title: string;
  description: string | null;
  pillarId: string | null;
  horizon: Goal["horizon"];
  targetDate: string | null;
  measure: Goal["measure"];
  unit: string | null;
  targetValue: number | null;
  currentValue: number | null;
  /** Manual goals only: where the number began. */
  startValue: number | null;
  progress: number;
  habitId: string | null;
  plannerGoalKey: string | null;
  businessKpiId: string | null;
  healthMetric: HealthMetric | null;
  /** FR-GOL-03 (F7): what has to be true for the goal to be done, in order. */
  criteria: GoalCriterionDto[];
  completedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Derived (FR-GOL-02); null without a target date or once complete. */
  status: GoalStatus | null;
}

export interface GoalCriterionDto {
  id: string;
  text: string;
  metAt: string | null;
}

type GoalRow = Goal & { criteria: GoalCriterion[] };
const withCriteria = {
  criteria: { orderBy: [{ sortOrder: "asc" as const }, { id: "asc" as const }] },
};

export const toCriterionDto = (c: GoalCriterion): GoalCriterionDto => ({
  id: c.id,
  text: c.text,
  metAt: c.metAt?.toISOString() ?? null,
});

const num = (d: { toNumber(): number } | null) => (d === null ? null : d.toNumber());

interface Measures {
  streaks: Map<string, number>;
  planner: Map<string, PlannerGoalValue>;
  kpis: Map<string, { latest: number | null; target: number | null }>;
  health: Map<HealthMetric, { latest: number | null; average7: number | null }>;
}

async function measures(userId: string): Promise<Measures> {
  const [statuses, planner, kpis, health] = await Promise.all([
    habitStatuses(userId, { includeArchived: true }),
    plannerGoalValues(userId),
    kpiValues(userId),
    metricValues(userId),
  ]);
  return {
    streaks: new Map(statuses.map((s) => [s.habit.id, s.before + (s.doneToday ? 1 : 0)])),
    planner,
    kpis,
    health,
  };
}

/** Weight goals track the latest value; the other metrics their 7-day average. */
function healthCurrent(metric: HealthMetric, health: Measures["health"]): number | null {
  const v = health.get(metric);
  if (!v) return null;
  return metric === "WEIGHT_KG" ? v.latest : v.average7;
}

function measuredValues(g: Goal, m: Measures): { target: number | null; current: number | null } {
  if (g.measure === "HABIT_STREAK" && g.habitId) {
    return { target: num(g.targetValue), current: m.streaks.get(g.habitId) ?? 0 };
  }
  if (g.measure === "PLANNER_GOAL" && g.plannerGoalKey) {
    const p = m.planner.get(g.plannerGoalKey);
    return p ? { target: p.target, current: p.current } : { target: null, current: null };
  }
  if (g.measure === "BUSINESS_KPI" && g.businessKpiId) {
    // The goal's own target wins; otherwise the KPI's weekly target.
    const k = m.kpis.get(g.businessKpiId);
    return { target: num(g.targetValue) ?? k?.target ?? null, current: k?.latest ?? null };
  }
  if (g.measure === "HEALTH_METRIC" && g.healthMetric) {
    return { target: num(g.targetValue), current: healthCurrent(g.healthMetric, m.health) };
  }
  return { target: num(g.targetValue), current: num(g.currentValue) };
}

function measuredProgress(g: Goal, m: Measures): number {
  if (g.completedAt) return 100;
  if (g.measure === "MANUAL") return g.progress;
  const v = measuredValues(g, m);
  // A health goal's starting value is kept in `current_value` (see ./health-start.ts).
  if (g.measure === "HEALTH_METRIC") {
    return healthProgress(v.target, num(g.currentValue), v.current) ?? g.progress;
  }
  return valueProgress(v.target, v.current) ?? g.progress;
}

function toGoalDto(g: GoalRow, m: Measures, today: string): GoalDto {
  const progress = measuredProgress(g, m);
  const values = measuredValues(g, m);
  const targetDate = g.targetDate ? fromDbDate(g.targetDate) : null;
  return {
    id: g.id,
    title: g.title,
    description: g.description,
    pillarId: g.pillarId,
    horizon: g.horizon,
    targetDate,
    measure: g.measure,
    unit: g.unit,
    targetValue: values.target,
    currentValue: values.current,
    startValue: num(g.startValue),
    progress,
    habitId: g.habitId,
    plannerGoalKey: g.plannerGoalKey,
    businessKpiId: g.businessKpiId,
    healthMetric: g.healthMetric,
    criteria: g.criteria.map(toCriterionDto),
    completedAt: g.completedAt?.toISOString() ?? null,
    archivedAt: g.archivedAt?.toISOString() ?? null,
    createdAt: g.createdAt.toISOString(),
    updatedAt: g.updatedAt.toISOString(),
    status: g.completedAt ? null : goalStatus(progress, todayIst(g.createdAt), targetDate, today),
  };
}

export async function listGoals(
  userId: string,
  options: { pillarId?: string; includeArchived?: boolean } = {},
): Promise<GoalDto[]> {
  const [rows, m] = await Promise.all([
    prisma.goal.findMany({
      where: {
        userId,
        ...(options.includeArchived ? {} : { archivedAt: null }),
        ...(options.pillarId ? { pillarId: options.pillarId } : {}),
      },
      include: withCriteria,
      orderBy: [
        { completedAt: { sort: "asc", nulls: "first" } },
        { targetDate: { sort: "asc", nulls: "last" } },
        { createdAt: "asc" },
        { id: "asc" },
      ],
    }),
    measures(userId),
  ]);
  const today = todayIst();
  return rows.map((g) => toGoalDto(g, m, today));
}

async function ownedGoal(userId: string, id: string): Promise<GoalRow> {
  const goal = await prisma.goal.findFirst({ where: { id, userId }, include: withCriteria });
  if (!goal) throw new AppError("NOT_FOUND", GOAL_NOT_FOUND);
  return goal;
}

export async function getGoal(userId: string, id: string): Promise<GoalDto> {
  const goal = await ownedGoal(userId, id);
  return toGoalDto(goal, await measures(userId), todayIst());
}

function invalid(field: string, message: string): never {
  throw new AppError("VALIDATION_FAILED", message, { fields: { [field]: message } });
}

async function checkLinks(
  userId: string,
  input: {
    pillarId?: string | null;
    habitId?: string | null;
    plannerGoalKey?: string | null;
    businessKpiId?: string | null;
  },
) {
  if (input.pillarId) {
    const pillar = await prisma.pillar.findFirst({
      where: { id: input.pillarId, userId },
      select: { id: true },
    });
    if (!pillar) throw new AppError("NOT_FOUND", "This pillar doesn't exist.");
  }
  if (input.habitId) {
    const habit = await prisma.habit.findFirst({
      where: { id: input.habitId, userId },
      select: { id: true },
    });
    if (!habit) throw new AppError("NOT_FOUND", "This habit doesn't exist.");
  }
  if (input.businessKpiId) {
    const kpi = await prisma.businessKpi.findFirst({
      where: { id: input.businessKpiId, userId },
      select: { id: true },
    });
    if (!kpi) throw new AppError("NOT_FOUND", "This KPI doesn't exist.");
  }
  if (input.plannerGoalKey && !(await plannerGoalValues(userId)).has(input.plannerGoalKey)) {
    throw new AppError("NOT_FOUND", "This goal isn't in your latest planner data.");
  }
}

interface MeasureFields {
  measure: GoalMeasure;
  habitId: string | null;
  plannerGoalKey: string | null;
  businessKpiId: string | null;
  healthMetric: HealthMetric | null;
  targetValue: number | null;
  currentValue: number | null;
  startValue: number | null;
  progress: number;
}

/** The measure's reference must be set and the others empty (DATABASE CHECK). */
function resolveMeasure(next: MeasureFields): MeasureFields {
  if (next.measure === "HABIT_STREAK") {
    if (!next.habitId) invalid("habitId", "Pick the habit whose streak measures this goal.");
    if (!next.targetValue || next.targetValue < 1) {
      invalid("targetValue", "Enter the streak length to reach, in days.");
    }
    return {
      ...next,
      plannerGoalKey: null,
      businessKpiId: null,
      healthMetric: null,
      currentValue: null,
      startValue: null,
    };
  }
  if (next.measure === "PLANNER_GOAL") {
    if (!next.plannerGoalKey)
      invalid("plannerGoalKey", "Pick the planner goal that measures this goal.");
    // Saved and target amounts come from the latest planner snapshot.
    return {
      ...next,
      habitId: null,
      businessKpiId: null,
      healthMetric: null,
      targetValue: null,
      currentValue: null,
      startValue: null,
    };
  }
  if (next.measure === "BUSINESS_KPI") {
    if (!next.businessKpiId) invalid("businessKpiId", "Pick the KPI that measures this goal.");
    // The current value comes from the KPI's latest week; a target here overrides the KPI's.
    return {
      ...next,
      habitId: null,
      plannerGoalKey: null,
      healthMetric: null,
      currentValue: null,
      startValue: null,
    };
  }
  if (next.measure === "HEALTH_METRIC") {
    if (!next.healthMetric)
      invalid("healthMetric", "Pick the health metric that measures this goal.");
    if (!next.targetValue) invalid("targetValue", "Enter the value to reach.");
    // current_value holds the starting value, so goals that go down can be measured.
    return {
      ...next,
      habitId: null,
      plannerGoalKey: null,
      businessKpiId: null,
      startValue: null,
    };
  }
  const fromValues = manualProgress(next.targetValue, next.startValue, next.currentValue);
  return {
    ...next,
    habitId: null,
    plannerGoalKey: null,
    businessKpiId: null,
    healthMetric: null,
    progress: fromValues ?? next.progress,
  };
}

/** The starting value of a health-measured goal (kept in current_value). */
async function healthStart(userId: string, metric: HealthMetric | null | undefined) {
  if (!metric) return null;
  return healthCurrent(metric, await metricValues(userId));
}

export async function createGoal(userId: string, input: GoalCreateInput): Promise<GoalDto> {
  await checkLinks(userId, input);
  const measure = (input.measure ?? "MANUAL") as GoalMeasure;
  const m = resolveMeasure({
    measure,
    habitId: input.habitId ?? null,
    plannerGoalKey: input.plannerGoalKey ?? null,
    businessKpiId: input.businessKpiId ?? null,
    healthMetric: input.healthMetric ?? null,
    targetValue: input.targetValue ?? null,
    currentValue:
      measure === "HEALTH_METRIC"
        ? await healthStart(userId, input.healthMetric)
        : (input.currentValue ?? null),
    startValue: input.startValue ?? null,
    progress: input.progress ?? 0,
  });
  const goal = await prisma.goal.create({
    data: {
      userId,
      title: input.title,
      description: input.description ?? null,
      pillarId: input.pillarId ?? null,
      horizon: input.horizon ?? "MEDIUM",
      targetDate: input.targetDate ? toDbDate(input.targetDate) : null,
      unit: input.unit ?? null,
      ...m,
      criteria: {
        create: (input.criteria ?? []).map((text, sortOrder) => ({ userId, text, sortOrder })),
      },
    },
    include: withCriteria,
  });
  return toGoalDto(goal, await measures(userId), todayIst());
}

export async function updateGoal(
  userId: string,
  id: string,
  input: GoalUpdateInput,
): Promise<GoalDto> {
  const current = await ownedGoal(userId, id);
  await checkLinks(userId, input);
  const {
    completed,
    archived,
    targetDate,
    measure,
    habitId,
    plannerGoalKey,
    businessKpiId,
    healthMetric,
    targetValue,
    currentValue,
    startValue,
    progress,
    expectedUpdatedAt,
    ...rest
  } = input;
  const nextMeasure = (measure ?? current.measure) as GoalMeasure;
  const nextMetric = healthMetric !== undefined ? healthMetric : current.healthMetric;
  // A new health measure (or metric) starts from today's value; otherwise the start stays.
  const restart =
    nextMeasure === "HEALTH_METRIC" &&
    (current.measure !== "HEALTH_METRIC" || nextMetric !== current.healthMetric);
  // Leaving a linked measure: keep the progress it had reached, not the one stored at the start.
  const progressNow =
    nextMeasure === "MANUAL" && current.measure !== "MANUAL" && progress === undefined
      ? measuredProgress(current, await measures(userId))
      : current.progress;
  const m = resolveMeasure({
    measure: nextMeasure,
    habitId: habitId !== undefined ? habitId : current.habitId,
    plannerGoalKey: plannerGoalKey !== undefined ? plannerGoalKey : current.plannerGoalKey,
    businessKpiId: businessKpiId !== undefined ? businessKpiId : current.businessKpiId,
    healthMetric: nextMetric,
    targetValue: targetValue !== undefined ? targetValue : num(current.targetValue),
    currentValue: restart
      ? await healthStart(userId, nextMetric)
      : nextMeasure === "HEALTH_METRIC"
        ? num(current.currentValue)
        : currentValue !== undefined
          ? currentValue
          : current.measure === "HEALTH_METRIC"
            ? null // It held the starting value, not a current one.
            : num(current.currentValue),
    startValue: startValue !== undefined ? startValue : num(current.startValue),
    progress: progress ?? progressNow,
  });
  const { count } = await prisma.goal.updateMany({
    where: { id, userId, ...atVersion(expectedUpdatedAt) },
    data: {
      ...rest,
      ...m,
      ...(targetDate === undefined ? {} : { targetDate: targetDate ? toDbDate(targetDate) : null }),
      ...(completed === undefined
        ? {}
        : { completedAt: completed ? (current.completedAt ?? new Date()) : null }),
      ...(archived === undefined
        ? {}
        : { archivedAt: archived ? (current.archivedAt ?? new Date()) : null }),
    },
  });
  assertSaved(count, expectedUpdatedAt, "goal");
  return getGoal(userId, id);
}

/** Deletes the goal; its tasks stay, without a goal. */
export async function deleteGoal(userId: string, id: string): Promise<null> {
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.goal.deleteMany({ where: { id, userId } });
    if (count === 0) throw new AppError("NOT_FOUND", GOAL_NOT_FOUND);
    await removeLinks(tx, userId, "goal", id);
  });
  return null;
}

/**
 * After a planner sync: stores the new progress of planner-measured goals, so
 * readers of the stored value (ranking, detectors) see it. Unchanged goals
 * aren't touched. Returns how many changed.
 */
export async function refreshPlannerGoals(userId: string): Promise<number> {
  const [goals, planner] = await Promise.all([
    prisma.goal.findMany({
      where: { userId, measure: "PLANNER_GOAL", completedAt: null },
      select: { id: true, plannerGoalKey: true, progress: true },
    }),
    plannerGoalValues(userId),
  ]);
  let changed = 0;
  for (const g of goals) {
    const p = g.plannerGoalKey ? planner.get(g.plannerGoalKey) : undefined;
    const progress = p ? valueProgress(p.target, p.current) : null;
    if (progress === null || progress === g.progress) continue;
    await prisma.goal.update({ where: { id: g.id }, data: { progress } });
    changed += 1;
  }
  return changed;
}
