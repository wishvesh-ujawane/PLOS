import "server-only";
import type { NotificationType } from "@/generated/prisma/client";
import { contentFor } from "@/lib/notifications";

/**
 * Email and push forms of the notification text (API §10.2–10.3). The wording
 * itself lives in `@/lib/notifications`, shared with the Android app.
 */
const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Plain text + minimal HTML email (API §10.2). */
export function emailFor(
  type: NotificationType,
  appUrl: string,
): { subject: string; text: string; html: string } {
  const c = contentFor(type);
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
  const c = contentFor(type);
  return JSON.stringify({ title: c.title, body: c.body, url: c.path, tag: type });
}
