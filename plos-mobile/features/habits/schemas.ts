import type { Habit } from "@/features/habits/use-habits";
import { RITUAL_TYPES, WORK_MODES } from "@/lib/habits";
import { z } from "zod";
import type { QueuedChange } from "~/lib/sync/outbox";
import { queueAction } from "~/lib/sync/registry";

/** Habits (API §7.6), checked on arrival and typed against the web's DTO. */
export const habitSchema: z.ZodType<Habit> = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  pillarId: z.string().nullable(),
  workModes: z.array(z.enum(WORK_MODES)),
  ritualType: z.enum(RITUAL_TYPES).nullable(),
  daysOfWeek: z.array(z.number()),
  timeMin: z.number().nullable(),
  sortOrder: z.number(),
  archivedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  streak: z.number(),
  doneToday: z.boolean(),
  dueToday: z.boolean(),
});
export const habitListSchema = z.array(habitSchema);
export const habitLogsSchema = z.array(z.object({ habitId: z.string(), date: z.string() }));
export type { Habit };

/**
 * Habit ticks work offline (PRD FR-MOB-04); creating, editing, archiving and
 * deleting habits are online-only. A tick is repeat-safe on the server.
 */
export const setHabitDone = queueAction<{ id: string; title: string; date: string; done: boolean }>(
  "habit.log",
  {
    build: ({ id, title, date, done }) => ({
      method: done ? "PUT" : "DELETE",
      path: `/api/habits/${id}/logs/${date}`,
      ...(done ? { body: {} } : {}),
      label: `${done ? "Done" : "Not done"}: ${title} (${date})`,
    }),
  },
);

const LOG_PATH = /^\/api\/habits\/([^/]+)\/logs\/(\d{4}-\d{2}-\d{2})$/;

/** Ticks made on this phone and not yet sent, by `habitId:date`. Pure. */
export function waitingTicks(waiting: readonly QueuedChange[]): Map<string, boolean> {
  const ticks = new Map<string, boolean>();
  for (const change of waiting) {
    if (change.action !== setHabitDone.name) continue;
    const match = LOG_PATH.exec(change.path);
    if (match) ticks.set(`${match[1]}:${match[2]}`, change.method === "PUT");
  }
  return ticks;
}

/**
 * Whether a habit is done on a day: this phone's tick, else the saved answer.
 * `doneToday` is about the day it was fetched (`asOf`), so after midnight it
 * still counts for yesterday and says nothing about today. Pure.
 */
export function isHabitDone(
  habit: Pick<Habit, "id" | "doneToday">,
  day: string,
  asOf: string,
  ticks: ReadonlyMap<string, boolean>,
  logged: ReadonlySet<string>,
): boolean {
  const key = `${habit.id}:${day}`;
  return ticks.get(key) ?? (day === asOf ? habit.doneToday : logged.has(key));
}
