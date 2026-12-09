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
