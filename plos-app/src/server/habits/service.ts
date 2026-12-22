import "server-only";
import type { Habit } from "@/generated/prisma/client";
import { addDays, diffDays, fromDbDate, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { STREAK_LOOKBACK_DAYS, appliesOn, streakBefore, type WeekdayModes } from "@/lib/habits";
import type { HabitCreateInput, HabitUpdateInput } from "@/lib/validations/habit";
import { assertSaved, atVersion } from "@/lib/versions";
import { unlinkGoals } from "@/server/goals/unlink";

/**
 * Habits and habit logs (PRD FR-HAB-01, API §7.6). A log row means "done"
 * that IST day. Every id is looked up with the owner (API §2.2).
 */
const HABIT_NOT_FOUND = "This habit doesn't exist.";
export const MAX_LOG_RANGE_DAYS = 92;

export interface HabitDto {
  id: string;
  title: string;
  description: string | null;
  pillarId: string | null;
  workModes: Habit["workModes"];
  ritualType: Habit["ritualType"];
  /** ISO weekdays (1 = Monday); empty = every day (FR-HAB-02). */
  daysOfWeek: number[];
  /** Minutes from IST midnight, or null. */
  timeMin: number | null;
  sortOrder: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Derived (API §7.6). */
  streak: number;
  doneToday: boolean;
  /** False on days the habit's work modes don't cover. */
  dueToday: boolean;
}

export interface HabitLogDto {
  habitId: string;
  date: string;
  note: string | null;
}

export interface HabitStatus {
  habit: Habit;
  /** Streak ending yesterday. */
  before: number;
  doneToday: boolean;
  dueToday: boolean;
}

/** Whether a habit applies on a day, given the owner's work modes (`dayRule`). */
type AppliesOnDay = (habit: Pick<Habit, "workModes" | "daysOfWeek">, day: string) => boolean;

/**
 * The due rule for `from`..`to`: the weekday's usual work mode, or the one the
 * owner chose for that day on Planning (`daily_entries.work_mode`, FR-PLN-01).
 */
async function dayRule(userId: string, from: string, to: string): Promise<AppliesOnDay> {
  const [user, chosen] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { workModeByWeekday: true },
    }),
    prisma.dailyEntry.findMany({
      where: {
        userId,
        workMode: { not: null },
        date: { gte: toDbDate(from), lte: toDbDate(to) },
      },
      select: { date: true, workMode: true },
    }),
  ]);
  const modes = (user.workModeByWeekday ?? {}) as WeekdayModes;
  const chosenOn = new Map(chosen.map((e) => [fromDbDate(e.date), e.workMode]));
  return (habit, day) =>
    appliesOn(habit.workModes, day, modes, habit.daysOfWeek, chosenOn.get(day) ?? null);
}

async function doneDaysByHabit(
  userId: string,
  habitIds: string[],
  today: string,
): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>(habitIds.map((id) => [id, []]));
  if (habitIds.length === 0) return map;
  const logs = await prisma.habitLog.findMany({
    where: {
      userId,
      habitId: { in: habitIds },
      date: { gte: toDbDate(addDays(today, -STREAK_LOOKBACK_DAYS)), lte: toDbDate(today) },
    },
    select: { habitId: true, date: true },
  });
  for (const l of logs) map.get(l.habitId)?.push(fromDbDate(l.date));
  return map;
}

function toStatuses(
  habits: Habit[],
  isDue: AppliesOnDay,
  done: Map<string, string[]>,
  today: string,
): HabitStatus[] {
  return habits.map((habit) => {
    const applies = (day: string) => isDue(habit, day);
    const doneDays = done.get(habit.id) ?? [];
    return {
      habit,
      before: streakBefore(doneDays, today, applies),
      doneToday: doneDays.includes(today),
      dueToday: applies(today),
    };
  });
}

async function statusesFor(userId: string, habits: Habit[], today: string): Promise<HabitStatus[]> {
  const [isDue, done] = await Promise.all([
    dayRule(userId, addDays(today, -STREAK_LOOKBACK_DAYS), today),
    doneDaysByHabit(
      userId,
      habits.map((h) => h.id),
      today,
    ),
  ]);
  return toStatuses(habits, isDue, done, today);
}

/** Streak inputs for habits (also used by the broken-streak nudge). */
export async function habitStatuses(
  userId: string,
  options: { includeArchived?: boolean; today?: string } = {},
): Promise<HabitStatus[]> {
  const habits = await prisma.habit.findMany({
    where: { userId, ...(options.includeArchived ? {} : { archivedAt: null }) },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }],
  });
  return statusesFor(userId, habits, options.today ?? todayIst());
}

export interface HabitProgress {
  done: number;
  due: number;
  longestStreak: number;
  /** The last 7 days, oldest first; a habit counts only on days it applies and existed. */
  week: Array<{ date: string; done: number; due: number }>;
}

const WEEK_DAYS = 7;

/** Habits for the Board's "Today's progress" (FR-BRD-10). */
export async function habitProgress(userId: string, date: string): Promise<HabitProgress> {
  const habits = await prisma.habit.findMany({ where: { userId, archivedAt: null } });
  const [isDue, done] = await Promise.all([
    dayRule(userId, addDays(date, -STREAK_LOOKBACK_DAYS), date),
    doneDaysByHabit(
      userId,
      habits.map((h) => h.id),
      date,
    ),
  ]);
  const statuses = toStatuses(habits, isDue, done, date);
  const week = Array.from({ length: WEEK_DAYS }, (_, i) => {
    const day = addDays(date, i - (WEEK_DAYS - 1));
    const due = habits.filter((h) => todayIst(h.createdAt) <= day && isDue(h, day));
    return {
      date: day,
      done: due.filter((h) => done.get(h.id)?.includes(day)).length,
      due: due.length,
    };
  });
  return {
    done: statuses.filter((s) => s.dueToday && s.doneToday).length,
    due: statuses.filter((s) => s.dueToday).length,
    longestStreak: Math.max(0, ...statuses.map((s) => s.before + (s.doneToday ? 1 : 0))),
    week,
  };
}

export interface HabitRangeStat {
  habitId: string;
  title: string;
  pillarId: string | null;
  done: number;
  due: number;
}

/**
 * Done vs due per habit for `from`..`to` (weekly review, FR-REV-02). A habit
 * counts only on days it applies and existed.
 */
export async function habitRangeStats(
  userId: string,
  from: string,
  to: string,
): Promise<HabitRangeStat[]> {
  const habits = await prisma.habit.findMany({ where: { userId, archivedAt: null } });
  if (habits.length === 0 || to < from) return [];
  const [isDue, logs] = await Promise.all([
    dayRule(userId, from, to),
    prisma.habitLog.findMany({
      where: {
        userId,
        habitId: { in: habits.map((h) => h.id) },
        date: { gte: toDbDate(from), lte: toDbDate(to) },
      },
      select: { habitId: true, date: true },
    }),
  ]);
  const days = Array.from({ length: diffDays(from, to) + 1 }, (_, i) => addDays(from, i));
  return habits.map((h) => {
    const due = days.filter((d) => todayIst(h.createdAt) <= d && isDue(h, d));
    const done = new Set(logs.filter((l) => l.habitId === h.id).map((l) => fromDbDate(l.date)));
    return {
      habitId: h.id,
      title: h.title,
      pillarId: h.pillarId,
      done: due.filter((d) => done.has(d)).length,
      due: due.length,
    };
  });
}

function toHabitDto(s: HabitStatus): HabitDto {
  const h = s.habit;
  return {
    id: h.id,
    title: h.title,
    description: h.description,
    pillarId: h.pillarId,
    workModes: h.workModes,
    ritualType: h.ritualType,
    daysOfWeek: [...h.daysOfWeek].sort((a, b) => a - b),
    timeMin: h.timeMin,
    sortOrder: h.sortOrder,
    archivedAt: h.archivedAt?.toISOString() ?? null,
    createdAt: h.createdAt.toISOString(),
    updatedAt: h.updatedAt.toISOString(),
    streak: s.before + (s.doneToday ? 1 : 0),
    doneToday: s.doneToday,
    dueToday: s.dueToday,
  };
}

export async function listHabits(
  userId: string,
  options: { includeArchived?: boolean } = {},
): Promise<HabitDto[]> {
  return (await habitStatuses(userId, options)).map(toHabitDto);
}

async function ownedHabit(userId: string, id: string): Promise<Habit> {
  const habit = await prisma.habit.findFirst({ where: { id, userId } });
  if (!habit) throw new AppError("NOT_FOUND", HABIT_NOT_FOUND);
  return habit;
}

async function habitDto(userId: string, habit: Habit): Promise<HabitDto> {
  const [status] = await statusesFor(userId, [habit], todayIst());
  return toHabitDto(status);
}

async function checkPillar(userId: string, pillarId: string | null | undefined) {
  if (!pillarId) return;
  const found = await prisma.pillar.findFirst({
    where: { id: pillarId, userId },
    select: { id: true },
  });
  if (!found) throw new AppError("NOT_FOUND", "This pillar doesn't exist.");
}

export async function createHabit(userId: string, input: HabitCreateInput): Promise<HabitDto> {
  await checkPillar(userId, input.pillarId);
  const last = await prisma.habit.aggregate({ where: { userId }, _max: { sortOrder: true } });
  const habit = await prisma.habit.create({
    data: {
      userId,
      title: input.title,
      description: input.description ?? null,
      pillarId: input.pillarId ?? null,
      workModes: input.workModes ?? [],
      ritualType: input.ritualType ?? null,
      daysOfWeek: input.daysOfWeek ?? [],
      timeMin: input.timeMin ?? null,
      sortOrder: input.sortOrder ?? (last._max.sortOrder ?? -1) + 1,
    },
  });
  return habitDto(userId, habit);
}

export async function updateHabit(
  userId: string,
  id: string,
  input: HabitUpdateInput,
): Promise<HabitDto> {
  const current = await ownedHabit(userId, id);
  await checkPillar(userId, input.pillarId);
  const { archived, expectedUpdatedAt, ...fields } = input;
  const archivedAt =
    archived === undefined ? undefined : archived ? (current.archivedAt ?? new Date()) : null;
  const { count } = await prisma.habit.updateMany({
    where: { id, userId, ...atVersion(expectedUpdatedAt) },
    data: { ...fields, ...(archivedAt === undefined ? {} : { archivedAt }) },
  });
  assertSaved(count, expectedUpdatedAt, "habit");
  return habitDto(userId, await ownedHabit(userId, id));
}

/**
 * Deletes the habit and its history (archiving keeps the history). Goals
 * measured by its streak switch to a manual measure first, keeping the
 * progress last calculated from it; otherwise the goals CHECK would block the
 * delete.
 */
export async function deleteHabit(userId: string, id: string): Promise<null> {
  const habit = await ownedHabit(userId, id);
  const [status] = await statusesFor(userId, [habit], todayIst());
  const streak = status!.before + (status!.doneToday ? 1 : 0);
  const count = await prisma.$transaction(async (tx) => {
    await unlinkGoals(tx, { userId, habitId: id }, (goal) => ({
      target: goal.targetValue?.toNumber() ?? null,
      current: streak,
    }));
    return (await tx.habit.deleteMany({ where: { id, userId } })).count;
  });
  if (count === 0) throw new AppError("NOT_FOUND", HABIT_NOT_FOUND);
  return null;
}

/** Done days for every habit in a range (at most 92 days, `from ≤ to`). */
export async function listLogs(
  userId: string,
  from: string,
  to: string,
): Promise<Array<{ habitId: string; date: string }>> {
  const span = diffDays(from, to);
  if (span < 0 || span >= MAX_LOG_RANGE_DAYS) {
    throw new AppError("VALIDATION_FAILED", "Pick a range of at most 92 days.", {
      fields: { to: "Pick a range of at most 92 days." },
    });
  }
  const logs = await prisma.habitLog.findMany({
    where: { userId, date: { gte: toDbDate(from), lte: toDbDate(to) } },
    orderBy: [{ date: "asc" }, { habitId: "asc" }],
    select: { habitId: true, date: true },
  });
  return logs.map((l) => ({ habitId: l.habitId, date: fromDbDate(l.date) }));
}

/** Marks a day done; marking again only updates the note (repeat-safe). */
export async function markDone(
  userId: string,
  habitId: string,
  date: string,
  note: string | null | undefined,
): Promise<HabitLogDto> {
  await ownedHabit(userId, habitId);
  if (date > todayIst()) {
    throw new AppError("VALIDATION_FAILED", "You can't mark a future day done.", {
      fields: { date: "You can't mark a future day done." },
    });
  }
  const log = await prisma.habitLog.upsert({
    where: { habitId_date: { habitId, date: toDbDate(date) } },
    create: { userId, habitId, date: toDbDate(date), note: note ?? null },
    update: note === undefined ? {} : { note },
  });
  return { habitId, date, note: log.note };
}

/** Marks a day not done (repeat-safe). */
export async function markUndone(userId: string, habitId: string, date: string): Promise<null> {
  await ownedHabit(userId, habitId);
  await prisma.habitLog.deleteMany({ where: { userId, habitId, date: toDbDate(date) } });
  return null;
}
