import { checkInSchema } from "@/lib/validations/health";

/**
 * "How long did you sleep last night?" in Plan your day (PRD FR-PLN-10,
 * FR-HLT-01). Only a value the owner changed is saved; emptying a saved one
 * clears it, as on the web. Pure.
 */
export type SleepAnswer =
  /** `hours` is the value to save; left out when there is nothing to save. */
  { ok: true; hours?: number | null } | { ok: false; error: string };

/** `typed` is null until the owner touches the field; `saved` is the day's value now. */
export function sleepAnswer(typed: string | null, saved: number | null): SleepAnswer {
  if (typed === null) return { ok: true };
  const raw = typed.trim().replace(",", ".");
  const hours = raw ? Number(raw) : null;
  if (Number.isNaN(hours)) return { ok: false, error: "Use a number." };
  const parsed = checkInSchema.safeParse({ sleepHours: hours });
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Use 0 to 24 hours." };
  return hours === saved ? { ok: true } : { ok: true, hours };
}
