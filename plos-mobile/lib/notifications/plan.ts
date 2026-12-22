import { addDays, diffDays, istDayRange, todayIst, weekStart } from "@/lib/dates";
import { daysUntil, doseTimesOn, type MedicationSchedule } from "@/lib/health";
import {
  checkupDue,
  effectiveTimeMin,
  keyDateDue,
  MEDICATION_WINDOW_MIN,
  SEND_WINDOW_MIN,
  type NotificationType,
  type QuietHours,
} from "@/lib/notifications";
import { isSunday } from "@/lib/reviews";

/**
 * Reminders the phone sets for itself (ARCHITECTURE §19.6, API §7.17
 * "Delivery"): the server dispatcher's rules, worked out a few days ahead so
 * they arrive offline. Pure; the inputs come from the last sync.
 */
export const PHONE_TYPES = [
  "MORNING_BRIEF",
  "EVENING_CHECKIN",
  "WEEKLY_REVIEW",
  "MEDICATION",
  "CHECKUP",
  "KEY_DATE",
] as const satisfies readonly NotificationType[];
export type PhoneType = (typeof PHONE_TYPES)[number];

export const DAYS_AHEAD = 7;

export interface ReminderInputs {
  now: Date;
  quiet: QuietHours;
  /** Push preferences: the phone sets only types with push on. */
  push: Partial<Record<PhoneType, { enabled: boolean; timeMin: number | null }>>;
  checkedInToday: boolean;
  /** This week's review is final, so this Sunday's reminder is skipped. */
  reviewFinalThisWeek: boolean;
  checkupsDueOn: readonly string[];
  keyDates: readonly { nextOccurrence: string; leadDays: readonly number[] }[];
  medications: readonly (MedicationSchedule & { id: string })[];
  /** Today's doses already taken or skipped, as `medicationId@minutes`. */
  recordedToday: ReadonlySet<string>;
}

export interface Reminder {
  /** Stable, so a rebuild replaces rather than duplicates: `TYPE:date[:ref]`. */
  key: string;
  type: PhoneType;
  at: Date;
  /** From yesterday's list: kept if it's still set, never set again. */
  keepOnly: boolean;
}

/** The instant of a minute of an IST calendar day; 1440 and up is the next day. */
export function istInstant(date: string, minute: number): Date {
  return new Date(istDayRange(date).start.getTime() + minute * 60_000);
}

/** How long after its time a reminder may still go out: the server's send window. */
const windowMs = (type: PhoneType) =>
  (type === "MEDICATION" ? MEDICATION_WINDOW_MIN : SEND_WINDOW_MIN) * 60_000;

/**
 * Every reminder wanted now: the days ahead, and those due inside their send
 * window that Android may still be about to show. Yesterday's list is included
 * because its last reminders can fall after midnight (a dose at 23:50, or a time
 * inside quiet hours, which waits for them to end).
 */
export function planReminders(input: ReminderInputs): Reminder[] {
  const today = todayIst(input.now);
  const out: Reminder[] = [];
  const add = (type: PhoneType, date: string, minute: number, ref?: string) => {
    const at = istInstant(date, minute);
    if (at.getTime() + windowMs(type) <= input.now.getTime()) return;
    const key = ref ? `${type}:${date}:${ref}` : `${type}:${date}`;
    out.push({ key, type, at, keepOnly: date < today });
  };

  for (let i = -1; i < DAYS_AHEAD; i++) {
    const date = addDays(today, i);
    const daily = (type: PhoneType, due: boolean) => {
      const p = input.push[type];
      if (!due || !p?.enabled || p.timeMin === null) return;
      add(type, date, effectiveTimeMin(p.timeMin, input.quiet));
    };
    daily("MORNING_BRIEF", true);
    daily("EVENING_CHECKIN", !(i === 0 && input.checkedInToday));
    daily(
      "WEEKLY_REVIEW",
      isSunday(date) && !(input.reviewFinalThisWeek && weekStart(date) === weekStart(today)),
    );
    daily(
      "CHECKUP",
      input.checkupsDueOn.some((due) => checkupDue(daysUntil(due, date))),
    );
    daily(
      "KEY_DATE",
      input.keyDates.some((k) => keyDateDue(diffDays(date, k.nextOccurrence), k.leadDays)),
    );
    if (input.push.MEDICATION?.enabled) {
      for (const m of input.medications) {
        for (const minute of doseTimesOn(m, date)) {
          const ref = `${m.id}@${minute}`;
          // Medicine reminders ignore quiet hours (FR-NOT-04).
          if (!(i === 0 && input.recordedToday.has(ref))) add("MEDICATION", date, minute, ref);
        }
      }
    }
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** A reminder Android holds: when it was set for, or `null` if that can't be read. */
export interface SetReminder {
  key: string;
  at: Date | null;
}

/**
 * What to change so the phone holds the plan. Reminders that are already right
 * are left alone, including ones that are due but not shown yet: Android can
 * deliver late, and setting everything again would lose them. Pure.
 */
export function reminderChanges(
  plan: readonly Reminder[],
  held: readonly SetReminder[],
  now: Date,
): { cancel: string[]; set: Reminder[] } {
  const wanted = new Map(plan.map((r) => [r.key, r]));
  const current = new Map(held.map((r) => [r.key, r]));
  const ahead = (r: Reminder) => r.at.getTime() > now.getTime();
  return {
    cancel: held.filter((r) => !wanted.has(r.key)).map((r) => r.key),
    // Setting a key again replaces it. A time already past can't be set.
    set: plan.filter((r) => {
      const before = current.get(r.key);
      if (!ahead(r)) return false;
      return before ? before.at?.getTime() !== r.at.getTime() : !r.keepOnly;
    }),
  };
}
