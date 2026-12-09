import { diffDays, istDayRange, weekStart } from "@/lib/dates";
import type { DetectorContext, NudgeDraft } from "./rules";

/**
 * Health nudge rules (PRD §8.6 Health, FR-HLT-03..04). Pure. Titles and
 * bodies carry no health values (DATABASE §9.5): they point to the Health page.
 */
export const NO_CHECKIN_DAYS = 3;
export const NO_WORKOUT_DAYS = 5;
export const LOW_SLEEP_NIGHTS = 4;
export const CHECKUP_ALERT_DAYS = [14, 3] as const;
const TTL_DAYS = 7;

type Ctx = DetectorContext & { pillarId: string | null };
const expiry = (ctx: DetectorContext) => new Date(ctx.now.getTime() + TTL_DAYS * 86_400_000);
const base = (ctx: Ctx) => ({
  linkUrl: "/health",
  entityType: null,
  entityId: null,
  pillarId: ctx.pillarId,
  expiresAt: expiry(ctx),
});

/** No check-in for 3 days, once the owner has started checking in. */
export function noCheckInRule(lastCheckInOn: string | null, ctx: Ctx): NudgeDraft[] {
  if (lastCheckInOn === null || diffDays(lastCheckInOn, ctx.today) < NO_CHECKIN_DAYS) return [];
  return [
    {
      kind: "health_no_checkin",
      dedupeKey: `health_no_checkin:${weekStart(ctx.today)}`,
      severity: "INFO",
      title: "No health check-in lately",
      body: "A thirty-second check-in tonight keeps your trends and the coach up to date.",
      ...base(ctx),
    },
  ];
}

/** No workout for 5 days, for someone who has worked out in the last two months. */
export function noWorkoutRule(lastWorkoutOn: string | null, ctx: Ctx): NudgeDraft[] {
  if (lastWorkoutOn === null || diffDays(lastWorkoutOn, ctx.today) < NO_WORKOUT_DAYS) return [];
  return [
    {
      kind: "health_no_workout",
      dedupeKey: `health_no_workout:${weekStart(ctx.today)}`,
      severity: "INFO",
      title: "Time to move",
      body: "No workout logged for a few days. Even a short walk counts.",
      ...base(ctx),
    },
  ];
}

/** Average sleep under the target over the last 7 days (at least 4 nights logged). */
export function lowSleepRule(nights: number[], targetHours: number, ctx: Ctx): NudgeDraft[] {
  if (nights.length < LOW_SLEEP_NIGHTS) return [];
  const average = nights.reduce((a, b) => a + b, 0) / nights.length;
  if (average >= targetHours) return [];
  return [
    {
      kind: "health_low_sleep",
      dedupeKey: `health_low_sleep:${weekStart(ctx.today)}`,
      severity: "WARN",
      title: "Sleep has been short this week",
      body: `Your nights have averaged under ${targetHours} hours. Try winding down a little earlier.`,
      ...base(ctx),
    },
  ];
}

/** Doses marked MISSED in the last day: one nudge per day. */
export function doseMissedRule(missed: number, ctx: Ctx): NudgeDraft[] {
  if (missed === 0) return [];
  return [
    {
      kind: "dose_missed",
      dedupeKey: `dose_missed:${ctx.today}`,
      severity: "WARN",
      title: "A medicine dose was missed",
      body: "Check today's doses on the Health page. For questions about a missed dose, ask your doctor or pharmacist.",
      ...base(ctx),
      expiresAt: istDayRange(ctx.today).end,
    },
  ];
}

export interface DueCheckup {
  id: string;
  type: string;
  nextDueOn: string;
}

/** A checkup 14 and 3 days before it's due, and once overdue (FR-HLT-04). */
export function checkupDueRule(checkups: DueCheckup[], ctx: Ctx): NudgeDraft[] {
  const [early, late] = CHECKUP_ALERT_DAYS;
  return checkups.flatMap((c) => {
    const days = diffDays(ctx.today, c.nextDueOn);
    if (days > early) return [];
    const step = days < 0 ? "overdue" : days <= late ? String(late) : String(early);
    return [
      {
        kind: "checkup_due",
        dedupeKey: `checkup_due:${c.id}:${c.nextDueOn}:${step}`,
        severity: days < 0 ? "WARN" : "INFO",
        title: days < 0 ? "A checkup is overdue" : "A checkup is coming up",
        body:
          days < 0
            ? `${c.type} was due ${-days} ${-days === 1 ? "day" : "days"} ago. Book it when you can.`
            : `${c.type} is due in ${days} ${days === 1 ? "day" : "days"}. Book it now.`,
        ...base(ctx),
        entityType: "checkup",
        entityId: c.id,
      },
    ];
  });
}
