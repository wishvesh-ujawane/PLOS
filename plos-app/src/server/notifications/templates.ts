import "server-only";
import type { NotificationType } from "@/generated/prisma/client";

/**
 * Notification text (PRD FR-NOT-03, API §10.2–10.3). Fixed, neutral wording:
 * no amounts, health values, medicine names or other people's details, only
 * a link into PLOS. Templates take no personal data, so none can leak.
 */
export interface NotificationContent {
  title: string;
  body: string;
  /** Path inside the app. */
  path: string;
}

const CONTENT: Record<NotificationType, NotificationContent> = {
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

export function contentFor(type: NotificationType): NotificationContent {
  return CONTENT[type];
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Plain text + minimal HTML email (API §10.2). */
export function emailFor(
  type: NotificationType,
  appUrl: string,
): { subject: string; text: string; html: string } {
  const c = CONTENT[type];
  const link = `${appUrl.replace(/\/$/, "")}${c.path}`;
  const footer = "You get this because it's on in PLOS Settings → Notifications.";
  return {
    subject: c.title,
    text: `${c.body}\n\nOpen PLOS: ${link}\n\n${footer}\n`,
    html: `<p>${escapeHtml(c.body)}</p><p><a href="${escapeHtml(link)}">Open PLOS</a></p><p><small>${escapeHtml(footer)}</small></p>`,
  };
}

/** Push payload (≤ 2 KB JSON, API §10.3). */
export function pushPayload(type: NotificationType): string {
  const c = CONTENT[type];
  return JSON.stringify({ title: c.title, body: c.body, url: c.path, tag: type });
}
