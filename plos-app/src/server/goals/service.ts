import "server-only";
import type { Goal } from "@/generated/prisma/client";
import { fromDbDate, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { goalStatus, valueProgress, type GoalMeasure, type GoalStatus } from "@/lib/goals";
import type { GoalCreateInput, GoalUpdateInput } from "@/lib/validations/goal";
import { kpiValues } from "@/server/businesses/kpis";
import { plannerGoalValues, type PlannerGoalValue } from "@/server/finance/service";
import { habitStatuses } from "@/server/habits/service";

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
  progress: number;
  habitId: string | null;
  plannerGoalKey: string | null;
  businessKpiId: string | null;
  milestones: string[];
  completedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Derived (FR-GOL-02); null without a target date or once complete. */
  status: GoalStatus | null;
}

const num = (d: { toNumber(): number } | null) => (d === null ? null : d.toNumber());

interface Measures {
  streaks: Map<string, number>;
  planner: Map<string, PlannerGoalValue>;
  kpis: Map<string, { latest: number | null; target: number | null }>;
}

async function measures(userId: string): Promise<Measures> {
  const [statuses, planner, kpis] = await Promise.all([
    habitStatuses(userId, { includeArchived: true }),
    plannerGoalValues(userId),
    kpiValues(userId),
  ]);
  return {
    streaks: new Map(statuses.map((s) => [s.habit.id, s.before + (s.doneToday ? 1 : 0)])),
    planner,
    kpis,
  };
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
  return { target: num(g.targetValue), current: num(g.currentValue) };
}

function measuredProgress(g: Goal, m: Measures): number {
  if (g.completedAt) return 100;
  if (g.measure === "MANUAL") return g.progress;
  const v = measuredValues(g, m);
  return valueProgress(v.target, v.current) ?? g.progress;
}

function toGoalDto(g: Goal, m: Measures, today: string): GoalDto {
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
    progress,
    habitId: g.habitId,
    plannerGoalKey: g.plannerGoalKey,
    businessKpiId: g.businessKpiId,
    milestones: g.milestones,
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

async function ownedGoal(userId: string, id: string): Promise<Goal> {
  const goal = await prisma.goal.findFirst({ where: { id, userId } });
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
  targetValue: number | null;
  currentValue: number | null;
  progress: number;
}

/** The measure's reference must be set and the others empty (DATABASE CHECK). */
function resolveMeasure(next: MeasureFields): MeasureFields {
  if (next.measure === "HABIT_STREAK") {
    if (!next.habitId) invalid("habitId", "Pick the habit whose streak measures this goal.");
    if (!next.targetValue || next.targetValue < 1) {
      invalid("targetValue", "Enter the streak length to reach, in days.");
    }
    return { ...next, plannerGoalKey: null, businessKpiId: null, currentValue: null };
  }
  if (next.measure === "PLANNER_GOAL") {
    if (!next.plannerGoalKey)
      invalid("plannerGoalKey", "Pick the planner goal that measures this goal.");
    // Saved and target amounts come from the latest planner snapshot.
    return { ...next, habitId: null, businessKpiId: null, targetValue: null, currentValue: null };
  }
  if (next.measure === "BUSINESS_KPI") {
    if (!next.businessKpiId) invalid("businessKpiId", "Pick the KPI that measures this goal.");
    // The current value comes from the KPI's latest week; a target here overrides the KPI's.
    return { ...next, habitId: null, plannerGoalKey: null, currentValue: null };
  }
  const fromValues = valueProgress(next.targetValue, next.currentValue);
  return {
    ...next,
    habitId: null,
    plannerGoalKey: null,
    businessKpiId: null,
    progress: fromValues ?? next.progress,
  };
}

export async function createGoal(userId: string, input: GoalCreateInput): Promise<GoalDto> {
  await checkLinks(userId, input);
  const m = resolveMeasure({
    measure: (input.measure ?? "MANUAL") as GoalMeasure,
    habitId: input.habitId ?? null,
    plannerGoalKey: input.plannerGoalKey ?? null,
    businessKpiId: input.businessKpiId ?? null,
    targetValue: input.targetValue ?? null,
    currentValue: input.currentValue ?? null,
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
      milestones: input.milestones ?? [],
      ...m,
    },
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
    targetValue,
    currentValue,
    progress,
    ...rest
  } = input;
  const m = resolveMeasure({
    measure: (measure ?? current.measure) as GoalMeasure,
    habitId: habitId !== undefined ? habitId : current.habitId,
    plannerGoalKey: plannerGoalKey !== undefined ? plannerGoalKey : current.plannerGoalKey,
    businessKpiId: businessKpiId !== undefined ? businessKpiId : current.businessKpiId,
    targetValue: targetValue !== undefined ? targetValue : num(current.targetValue),
    currentValue: currentValue !== undefined ? currentValue : num(current.currentValue),
    progress: progress ?? current.progress,
  });
  const goal = await prisma.goal.update({
    where: { id },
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
  return toGoalDto(goal, await measures(userId), todayIst());
}

/** Deletes the goal; its tasks stay, without a goal. */
export async function deleteGoal(userId: string, id: string): Promise<null> {
  const { count } = await prisma.goal.deleteMany({ where: { id, userId } });
  if (count === 0) throw new AppError("NOT_FOUND", GOAL_NOT_FOUND);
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
