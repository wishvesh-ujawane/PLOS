import { addDays, diffDays, istDayRange, todayIst, weekStart } from "@/lib/dates";
import { daysUntil, doseTimesOn, type MedicationSchedule } from "@/lib/health";
import {
  checkupDue,
  inQuietHours,
  keyDateDue,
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
const DAY_MIN = 1440;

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
}

/**
 * The minute a scheduled type fires on a day: its time, or when quiet hours
 * end if that's still inside the send window of the same day; null when the
 * whole window is quiet. The first minute `scheduledDue` is true for.
 */
export function fireMinute(timeMin: number, quiet: QuietHours): number | null {
  for (let m = timeMin; m < Math.min(timeMin + SEND_WINDOW_MIN, DAY_MIN); m++) {
    if (!inQuietHours(m, quiet)) return m;
  }
  return null;
}

/** The instant of a minute of an IST calendar day. */
export function istInstant(date: string, minute: number): Date {
  return new Date(istDayRange(date).start.getTime() + minute * 60_000);
}

export function planReminders(input: ReminderInputs): Reminder[] {
  const today = todayIst(input.now);
  const out: Reminder[] = [];
  const add = (type: PhoneType, date: string, minute: number, ref?: string) => {
    const at = istInstant(date, minute);
    // A time already past has fired (or its window is being handled by the server's email).
    if (at.getTime() > input.now.getTime())
      out.push({ key: ref ? `${type}:${date}:${ref}` : `${type}:${date}`, type, at });
  };

  for (let i = 0; i < DAYS_AHEAD; i++) {
    const date = addDays(today, i);
    const daily = (type: PhoneType, due: boolean) => {
      const p = input.push[type];
      if (!due || !p?.enabled || p.timeMin === null) return;
      const minute = fireMinute(p.timeMin, input.quiet);
      if (minute !== null) add(type, date, minute);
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
