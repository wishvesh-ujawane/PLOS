import type { RoutineInput, RoutineSuggestion } from "@/lib/validations/onboarding";
import { parseTime, timeText } from "~/features/shell/time";

/**
 * The onboarding Routine step's form (PRD FR-ONB-01 (4)), as on the web
 * (features/onboarding/RoutineStep.tsx). Times are typed like "7:30". Pure.
 */
export type RoutineTimes = Record<
  | "wake"
  | "workStart"
  | "workEnd"
  | "weekdayStart"
  | "weekdayEnd"
  | "weekendStart"
  | "weekendEnd"
  | "quietStart"
  | "quietEnd",
  string
>;

const DEFAULTS = { wakeMin: 390, workStartMin: 570, workEndMin: 1080 };

export function initialTimes(
  s: RoutineSuggestion | null,
  quiet: { start: number; end: number },
): RoutineTimes {
  return {
    wake: timeText(s?.wakeMin ?? DEFAULTS.wakeMin),
    workStart: timeText(s?.workStartMin ?? DEFAULTS.workStartMin),
    workEnd: timeText(s?.workEndMin ?? DEFAULTS.workEndMin),
    weekdayStart: timeText(s?.sideProjectWeekday?.startMin),
    weekdayEnd: timeText(s?.sideProjectWeekday?.endMin),
    weekendStart: timeText(s?.sideProjectWeekend?.startMin),
    weekendEnd: timeText(s?.sideProjectWeekend?.endMin),
    quietStart: timeText(s?.quietStartMin ?? quiet.start),
    quietEnd: timeText(s?.quietEndMin ?? quiet.end),
  };
}

/** Minutes, or null when empty or not a time. An end of "0:00" means midnight at the end of the day. */
function minutes(text: string, asEnd = false): number | null {
  const value = parseTime(text);
  if (value === null || Number.isNaN(value)) return null;
  return asEnd && value === 0 ? 1440 : value;
}

/** Both times or neither; `undefined` when only one is set or one isn't a time. */
function slot(start: string, end: string): RoutineInput["sideProjectWeekday"] | undefined {
  if (!start.trim() && !end.trim()) return null;
  const startMin = minutes(start);
  const endMin = minutes(end, true);
  return startMin === null || endMin === null ? undefined : { startMin, endMin };
}

export function toRoutineInput(t: RoutineTimes): {
  input: RoutineInput | null;
  fields: Partial<Record<keyof RoutineTimes, string>>;
} {
  const fields: Partial<Record<keyof RoutineTimes, string>> = {};
  const required = (key: keyof RoutineTimes, asEnd = false) => {
    const value = minutes(t[key], asEnd);
    if (value === null) fields[key] = "Enter a time, like 7:30.";
    return value ?? 0;
  };
  const wakeMin = required("wake");
  const workStartMin = required("workStart");
  const workEndMin = required("workEnd", true);
  const quietStartMin = required("quietStart");
  const quietEndMin = required("quietEnd");
  const sideProjectWeekday = slot(t.weekdayStart, t.weekdayEnd);
  const sideProjectWeekend = slot(t.weekendStart, t.weekendEnd);
  if (sideProjectWeekday === undefined) fields.weekdayEnd = "Enter both times, or neither.";
  if (sideProjectWeekend === undefined) fields.weekendEnd = "Enter both times, or neither.";
  if (
    Object.keys(fields).length > 0 ||
    sideProjectWeekday === undefined ||
    sideProjectWeekend === undefined
  )
    return { input: null, fields };
  return {
    input: {
      wakeMin,
      workStartMin,
      workEndMin,
      quietStartMin,
      quietEndMin,
      sideProjectWeekday,
      sideProjectWeekend,
    },
    fields,
  };
}

/** Server field names → this form's fields. */
const FIELD_OF: Record<string, keyof RoutineTimes> = {
  wakeMin: "wake",
  workStartMin: "workStart",
  workEndMin: "workEnd",
  sideProjectWeekday: "weekdayEnd",
  sideProjectWeekend: "weekendEnd",
  quietStartMin: "quietStart",
  quietEndMin: "quietEnd",
};

export function routineFields(
  serverFields: Record<string, string>,
): Partial<Record<keyof RoutineTimes, string>> {
  const mapped: Partial<Record<keyof RoutineTimes, string>> = {};
  for (const [key, text] of Object.entries(serverFields))
    mapped[FIELD_OF[key.split(".")[0] ?? ""] ?? "workEnd"] = text;
  return mapped;
}
