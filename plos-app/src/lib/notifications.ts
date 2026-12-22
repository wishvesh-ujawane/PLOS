/**
 * Notification types the owner can set (PRD FR-NOT-01..02, DATABASE §10.1).
 * Shared by the server and Settings → Notifications. `TEST` is sent only on
 * request and has no preference.
 */
export const NOTIFICATION_TYPES = [
  "MORNING_BRIEF",
  "EVENING_CHECKIN",
  "WEEKLY_REVIEW",
  "MEDICATION",
  "CHECKUP",
  "KEY_DATE",
  "APPROVALS_WAITING",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const CHANNELS = ["PUSH", "EMAIL"] as const;
export type Channel = (typeof CHANNELS)[number];

export interface NotificationInfo {
  label: string;
  description: string;
  /** Default send time (minutes after IST midnight); null when it follows its own schedule. */
  defaultTimeMin: number | null;
}

export const NOTIFICATION_INFO: Record<NotificationType, NotificationInfo> = {
  MORNING_BRIEF: {
    label: "Morning brief",
    description: "A nudge to plan your day.",
    defaultTimeMin: 390,
  },
  EVENING_CHECKIN: {
    label: "Evening check-in",
    description: "A reminder to close your day, unless you've already checked in.",
    defaultTimeMin: 1260,
  },
  WEEKLY_REVIEW: {
    label: "Weekly review",
    description: "Sundays, until this week's review is done.",
    defaultTimeMin: 1080,
  },
  MEDICATION: {
    label: "Medicine reminders",
    description: "At each dose time you set. Sent during quiet hours too.",
    defaultTimeMin: null,
  },
  CHECKUP: {
    label: "Checkups",
    description: "14 days and 3 days before a checkup is due, and on the day.",
    defaultTimeMin: 540,
  },
  KEY_DATE: {
    label: "Key dates",
    description: "Before birthdays and other dates, as set on each date.",
    defaultTimeMin: 540,
  },
  APPROVALS_WAITING: {
    label: "Approvals waiting",
    description: "Once a day when a suggestion has waited more than a day.",
    defaultTimeMin: 1080,
  },
};

/** Types sent at a time the owner sets (medicine reminders follow the dose times). */
export function isScheduledType(type: NotificationType): boolean {
  return NOTIFICATION_INFO[type].defaultTimeMin !== null;
}

/** Every type that can be sent: those with a preference, plus the on-request test. */
export type SendableType = NotificationType | "TEST";

/**
 * Notification text (PRD FR-NOT-03, API §10.2–10.3). Fixed, neutral wording:
 * no amounts, health values, medicine names or other people's details, only
 * a link into PLOS. It takes no personal data, so none can leak. The server
 * (push, email) and the Android app's own reminders use the same text.
 */
export interface NotificationContent {
  title: string;
  body: string;
  /** Path inside the app. */
  path: string;
}

const CONTENT: Record<SendableType, NotificationContent> = {
  MORNING_BRIEF: {
    title: "Your morning brief",
    body: "Plan your day in PLOS.",
    path: "/today",
  },
  EVENING_CHECKIN: {
    title: "Evening check-in",
    body: "Take a minute to close your day.",
    path: "/health",
  },
  WEEKLY_REVIEW: {
    title: "Weekly review",
    body: "Your week is ready to review.",
    path: "/reviews",
  },
  MEDICATION: {
    title: "Medicine reminder",
    body: "It's time for a dose you scheduled.",
    path: "/health",
  },
  CHECKUP: {
    title: "Checkup reminder",
    body: "A checkup is coming up.",
    path: "/health",
  },
  KEY_DATE: {
    title: "Important date",
    body: "An important date is coming up.",
    path: "/relations",
  },
  APPROVALS_WAITING: {
    title: "Waiting for you",
    body: "Some suggestions are waiting for your decision.",
    path: "/approvals",
  },
  TEST: {
    title: "Test notification",
    body: "Notifications from PLOS work here.",
    path: "/settings/notifications",
  },
};

export function contentFor(type: SendableType): NotificationContent {
  return CONTENT[type];
}

/**
 * When notifications are due (PRD FR-NOT-01, FR-NOT-04; ARCHITECTURE §5.6).
 * Pure, and shared with the Android app, which schedules its own reminders by
 * the same rules (ARCHITECTURE §19.6). A scheduled type is due from its time
 * for a few hours (a late or missed tick still sends it), never during quiet
 * hours: a time inside quiet hours waits for them to end, which can be the next
 * morning. Medicine reminders ignore quiet hours and are due for an hour from
 * the dose time.
 *
 * Minutes count from midnight of the day a reminder belongs to (its slot), so
 * 1440 and up is the next day: just after midnight, yesterday's late reminders
 * are checked with `minutesIst + DAY_MIN`.
 */
export const DAY_MIN = 1440;
/** The server's scheduler runs this often (ARCHITECTURE §5.6). */
export const TICK_MIN = 15;
export const SEND_WINDOW_MIN = 180;
export const MEDICATION_WINDOW_MIN = 60;
export const CHECKUP_LEAD_DAYS = [14, 3, 0] as const;

export interface QuietHours {
  startMin: number;
  endMin: number;
}

/** Quiet hours may wrap midnight (default 22:30–06:30). */
export function inQuietHours(minutes: number, quiet: QuietHours): boolean {
  if (quiet.startMin === quiet.endMin) return false;
  return quiet.startMin < quiet.endMin
    ? minutes >= quiet.startMin && minutes < quiet.endMin
    : minutes >= quiet.startMin || minutes < quiet.endMin;
}

/**
 * When a reminder set for `timeMin` goes out: at its time, or when quiet hours
 * end if it falls inside them. 1440 and up means the next day (23:00 with quiet
 * hours until 6:30 → 1830). Not for medicine, which ignores quiet hours.
 */
export function effectiveTimeMin(timeMin: number, quiet: QuietHours): number {
  if (!inQuietHours(timeMin, quiet)) return timeMin;
  return quiet.endMin > timeMin ? quiet.endMin : quiet.endMin + DAY_MIN;
}

/** `minutesIst` counts from midnight of the reminder's own day (1440 and up: the next day). */
export function scheduledDue(timeMin: number, minutesIst: number, quiet: QuietHours): boolean {
  if (inQuietHours(minutesIst % DAY_MIN, quiet)) return false;
  const inWindow = (from: number) => minutesIst >= from && minutesIst < from + SEND_WINDOW_MIN;
  if (inWindow(effectiveTimeMin(timeMin, quiet))) return true;
  // Quiet hours that start before the next tick (22:20 with 22:30): no tick may
  // have seen it, so it's due when they end too. The send log keeps it to one.
  const next = timeMin + TICK_MIN - 1;
  const day = next >= DAY_MIN ? DAY_MIN : 0;
  return inQuietHours(next - day, quiet) && inWindow(effectiveTimeMin(next - day, quiet) + day);
}

/** `minutesIst` counts from midnight of the dose's own day (1440 and up: the next day). */
export function medicationDue(doseMin: number, minutesIst: number): boolean {
  return minutesIst >= doseMin && minutesIst < doseMin + MEDICATION_WINDOW_MIN;
}

export function checkupDue(daysUntilDue: number): boolean {
  return (CHECKUP_LEAD_DAYS as readonly number[]).includes(daysUntilDue);
}

export function keyDateDue(daysAway: number, leadDays: readonly number[]): boolean {
  return daysAway === 0 || leadDays.includes(daysAway);
}
