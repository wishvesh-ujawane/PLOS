import { checkInSchema } from "@/lib/validations/health";
import type { CheckIn, CheckInFields } from "./schemas";

/**
 * The health check-in form (PRD FR-HLT-01). The server leaves out-of-body
 * fields as they are and clears `null` ones, so only what the owner changed is
 * sent: a form filled in before the day was loaded can't erase saved values.
 * Sleep isn't a field here: it is asked in Plan your day. Pure.
 */
export const NUMBER_FIELDS = [
  { key: "steps", label: "Steps", pad: "number-pad" },
  { key: "workoutMin", label: "Workout (minutes)", pad: "number-pad" },
  { key: "weightKg", label: "Weight (kg)", pad: "decimal-pad" },
  { key: "waterL", label: "Water (litres)", pad: "decimal-pad" },
] as const;
type NumberKey = (typeof NUMBER_FIELDS)[number]["key"];

export interface CheckInForm extends Record<NumberKey, string> {
  workoutType: string;
  mood: number | null;
  energy: number | null;
}

/** What the check-in card says about sleep, in place of a field. */
export function sleepLine(hours: number | null | undefined): string {
  return hours === null || hours === undefined
    ? "Last night's sleep is asked in Plan your day."
    : `Last night's sleep: ${hours} hrs`;
}

export function formFromCheckIn(checkIn: CheckIn | null): CheckInForm {
  return {
    steps: checkIn?.steps?.toString() ?? "",
    workoutMin: checkIn?.workoutMin?.toString() ?? "",
    weightKg: checkIn?.weightKg?.toString() ?? "",
    waterL: checkIn?.waterL?.toString() ?? "",
    workoutType: checkIn?.workoutType ?? "",
    mood: checkIn?.mood ?? null,
    energy: checkIn?.energy ?? null,
  };
}

const isNumberKey = (key: string): key is NumberKey => NUMBER_FIELDS.some((f) => f.key === key);

/** The changed fields, checked with the shared rules; an emptied one is sent as `null`. */
export function checkInChanges(
  form: CheckInForm,
  changed: readonly (keyof CheckInForm)[],
):
  | { ok: true; fields: CheckInFields }
  | { ok: false; errors: Partial<Record<keyof CheckInForm, string>> } {
  const values: Record<string, unknown> = {};
  for (const key of changed) {
    if (!isNumberKey(key)) {
      values[key] = form[key];
      continue;
    }
    const raw = form[key].trim().replace(",", ".");
    const number = raw ? Number(raw) : null;
    if (Number.isNaN(number)) return { ok: false, errors: { [key]: "Use a number." } };
    values[key] = number;
  }
  const parsed = checkInSchema.safeParse(values);
  if (parsed.success) return { ok: true, fields: parsed.data };
  const errors: Partial<Record<keyof CheckInForm, string>> = {};
  for (const issue of parsed.error.issues) {
    const key = changed.find((k) => k === issue.path[0]);
    if (key) errors[key] ??= issue.message;
  }
  return { ok: false, errors };
}

/** The form as the saved check-in will show it, e.g. "7,50" as "7.5". */
export function storedCheckIn(form: CheckInForm): CheckInForm {
  const stored = { ...form, workoutType: form.workoutType.trim() };
  for (const { key } of NUMBER_FIELDS) {
    const raw = form[key].trim().replace(",", ".");
    stored[key] = raw ? String(Number(raw)) : "";
  }
  return stored;
}
