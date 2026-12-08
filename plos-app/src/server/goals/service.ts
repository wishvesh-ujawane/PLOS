import "server-only";
import type { Goal } from "@/generated/prisma/client";
import { fromDbDate, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { goalStatus, valueProgress, type GoalMeasure, type GoalStatus } from "@/lib/goals";
import type { GoalCreateInput, GoalUpdateInput } from "@/lib/validations/goal";
import { habitStatuses } from "@/server/habits/service";

/**
 * Goals (PRD FR-GOL-01..02, API §7.6). Manual goals take a progress value or
 * current/target values; habit-streak goals are measured from the habit's
 * streak. Every id is looked up with the owner (API §2.2).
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
  milestones: string[];
  completedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Derived (FR-GOL-02); null without a target date or once complete. */
  status: GoalStatus | null;
}

const num = (d: { toNumber(): number } | null) => (d === null ? null : d.toNumber());

async function streaks(userId: string): Promise<Map<string, number>> {
  const statuses = await habitStatuses(userId, { includeArchived: true });
  return new Map(statuses.map((s) => [s.habit.id, s.before + (s.doneToday ? 1 : 0)]));
}

function measuredProgress(g: Goal, habitStreaks: Map<string, number>): number {
  if (g.completedAt) return 100;
  if (g.measure === "HABIT_STREAK" && g.habitId) {
    return valueProgress(num(g.targetValue), habitStreaks.get(g.habitId) ?? 0) ?? g.progress;
  }
  return g.progress;
}

function toGoalDto(g: Goal, habitStreaks: Map<string, number>, today: string): GoalDto {
  const progress = measuredProgress(g, habitStreaks);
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
    targetValue: num(g.targetValue),
    currentValue:
      g.measure === "HABIT_STREAK" && g.habitId
        ? (habitStreaks.get(g.habitId) ?? 0)
        : num(g.currentValue),
    progress,
    habitId: g.habitId,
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
  const [rows, habitStreaks] = await Promise.all([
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
    streaks(userId),
  ]);
  const today = todayIst();
  return rows.map((g) => toGoalDto(g, habitStreaks, today));
}

async function ownedGoal(userId: string, id: string): Promise<Goal> {
  const goal = await prisma.goal.findFirst({ where: { id, userId } });
  if (!goal) throw new AppError("NOT_FOUND", GOAL_NOT_FOUND);
  return goal;
}

export async function getGoal(userId: string, id: string): Promise<GoalDto> {
  const goal = await ownedGoal(userId, id);
  return toGoalDto(goal, await streaks(userId), todayIst());
}

function invalid(field: string, message: string): never {
  throw new AppError("VALIDATION_FAILED", message, { fields: { [field]: message } });
}

async function checkLinks(
  userId: string,
  input: { pillarId?: string | null; habitId?: string | null },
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
}

interface MeasureFields {
  measure: GoalMeasure;
  habitId: string | null;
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
    return { ...next, currentValue: null };
  }
  const fromValues = valueProgress(next.targetValue, next.currentValue);
  return { ...next, habitId: null, progress: fromValues ?? next.progress };
}

export async function createGoal(userId: string, input: GoalCreateInput): Promise<GoalDto> {
  await checkLinks(userId, input);
  const m = resolveMeasure({
    measure: (input.measure ?? "MANUAL") as GoalMeasure,
    habitId: input.habitId ?? null,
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
  return toGoalDto(goal, await streaks(userId), todayIst());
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
    targetValue,
    currentValue,
    progress,
    ...rest
  } = input;
  const m = resolveMeasure({
    measure: (measure ?? current.measure) as GoalMeasure,
    habitId: habitId !== undefined ? habitId : current.habitId,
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
  return toGoalDto(goal, await streaks(userId), todayIst());
}

/** Deletes the goal; its tasks stay, without a goal. */
export async function deleteGoal(userId: string, id: string): Promise<null> {
  const { count } = await prisma.goal.deleteMany({ where: { id, userId } });
  if (count === 0) throw new AppError("NOT_FOUND", GOAL_NOT_FOUND);
  return null;
}
