import { habitCreateSchema, type HabitCreateInput } from "@/lib/validations/habit";
import type { RitualType, WorkMode } from "@/lib/habits";
import { parseTime, timeText } from "~/features/shell/time";
import type { Habit } from "./schemas";

/** The habit form (the web's HabitFormDialog, DESIGN §14.3 habit form). Pure. */
export interface HabitFormValues {
  title: string;
  description: string;
  pillarId: string;
  /** ISO weekdays; none = every day. */
  daysOfWeek: number[];
  /** "7:30" or "19:05"; empty = no time. */
  time: string;
  workModes: WorkMode[];
  ritualType: RitualType | "";
}

export function formFromHabit(habit: Habit | null): HabitFormValues {
  return {
    title: habit?.title ?? "",
    description: habit?.description ?? "",
    pillarId: habit?.pillarId ?? "",
    daysOfWeek: habit?.daysOfWeek ?? [],
    time: timeText(habit?.timeMin),
    workModes: habit?.workModes ?? [],
    ritualType: habit?.ritualType ?? "",
  };
}

export type HabitFormResult =
  | { ok: true; body: HabitCreateInput }
  | { ok: false; fields: Partial<Record<keyof HabitFormValues, string>> };

export function checkHabitForm(form: HabitFormValues): HabitFormResult {
  const timeMin = parseTime(form.time);
  if (Number.isNaN(timeMin))
    return { ok: false, fields: { time: "Use a time like 7:30 or 19:00." } };
  const parsed = habitCreateSchema.safeParse({
    title: form.title,
    description: form.description,
    pillarId: form.pillarId || null,
    daysOfWeek: [...form.daysOfWeek].sort((a, b) => a - b),
    timeMin,
    workModes: form.workModes,
    ritualType: form.ritualType || null,
  });
  if (parsed.success) return { ok: true, body: parsed.data };
  const fields: Partial<Record<keyof HabitFormValues, string>> = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path[0] === "timeMin" ? "time" : issue.path[0];
    if (typeof key === "string" && key in form && !(key in fields)) {
      fields[key as keyof HabitFormValues] = issue.message;
    }
  }
  return { ok: false, fields };
}
