import { describe, expect, it } from "vitest";
import {
  checkupDue,
  contentFor,
  inQuietHours,
  keyDateDue,
  medicationDue,
  scheduledDue,
} from "@/lib/notifications";
import { appIsThere, logKey } from "./rules";
import { emailFor, pushPayload } from "./templates";

const QUIET = { startMin: 22 * 60 + 30, endMin: 6 * 60 + 30 };
const h = (hours: number, minutes = 0) => hours * 60 + minutes;

describe("quiet hours (FR-NOT-04)", () => {
  it("wraps midnight and has an exclusive end", () => {
    expect(inQuietHours(h(23), QUIET)).toBe(true);
    expect(inQuietHours(h(2), QUIET)).toBe(true);
    expect(inQuietHours(h(6, 30), QUIET)).toBe(false);
    expect(inQuietHours(h(22, 29), QUIET)).toBe(false);
    expect(inQuietHours(h(13), { startMin: h(12), endMin: h(14) })).toBe(true);
    expect(inQuietHours(h(13), { startMin: h(12), endMin: h(12) })).toBe(false);
  });
});

describe("scheduledDue", () => {
  it("is due from its time for three hours, outside quiet hours", () => {
    expect(scheduledDue(h(9), h(8, 55), QUIET)).toBe(false);
    expect(scheduledDue(h(9), h(9), QUIET)).toBe(true);
    expect(scheduledDue(h(9), h(11, 55), QUIET)).toBe(true);
    expect(scheduledDue(h(9), h(12), QUIET)).toBe(false);
  });

  it("waits for quiet hours to end", () => {
    expect(scheduledDue(h(6), h(6, 5), QUIET)).toBe(false);
    expect(scheduledDue(h(6), h(6, 30), QUIET)).toBe(true);
    expect(scheduledDue(h(23), h(23, 5), QUIET)).toBe(false);
  });
});

describe("medicine, checkup and key-date timing", () => {
  it("medicine reminders are due for an hour, quiet hours or not", () => {
    expect(medicationDue(h(23), h(23, 10))).toBe(true);
    expect(medicationDue(h(23), h(22, 59))).toBe(false);
    expect(medicationDue(h(23), h(24))).toBe(false);
  });

  it("checkups 14 and 3 days before and on the day; key dates on their lead days", () => {
    expect([14, 13, 3, 1, 0, -1].map(checkupDue)).toEqual([true, false, true, false, true, false]);
    expect(keyDateDue(7, [14, 7, 1])).toBe(true);
    expect(keyDateDue(0, [])).toBe(true);
    expect(keyDateDue(5, [14, 7, 1])).toBe(false);
  });

  it("builds the log key as type:refId:slot:channel", () => {
    expect(logKey("MORNING_BRIEF", "u1", "2026-12-10", "PUSH")).toBe(
      "MORNING_BRIEF:u1:2026-12-10:PUSH",
    );
  });
});

describe("appIsThere (D-28)", () => {
  it("counts on the Android app for a week after it was last seen", () => {
    const now = new Date("2026-12-10T06:00:00Z");
    const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    expect(appIsThere(daysAgo(0), now)).toBe(true);
    expect(appIsThere(daysAgo(7), now)).toBe(true);
    expect(appIsThere(daysAgo(7.01), now)).toBe(false);
    expect(appIsThere(null, now)).toBe(false);
  });
});

describe("templates (FR-NOT-03)", () => {
  const TYPES = [
    "MORNING_BRIEF",
    "EVENING_CHECKIN",
    "WEEKLY_REVIEW",
    "MEDICATION",
    "CHECKUP",
    "KEY_DATE",
    "APPROVALS_WAITING",
    "TEST",
  ] as const;

  it("never carry numbers, amounts or names; they link into the app", () => {
    for (const type of TYPES) {
      const c = contentFor(type);
      const email = emailFor(type, "https://plos.example.test/");
      const words = `${c.title} ${c.body} ${email.subject} ${email.text}`.replace(
        "https://plos.example.test",
        "",
      );
      expect(words).not.toMatch(/[0-9₹$]/);
      expect(c.path.startsWith("/")).toBe(true);
      expect(email.text).toContain(`https://plos.example.test${c.path}`);
      expect(JSON.parse(pushPayload(type))).toEqual({
        title: c.title,
        body: c.body,
        url: c.path,
        tag: type,
      });
    }
  });

  it("escapes the email HTML", () => {
    expect(emailFor("TEST", "https://x.test/?a=1&b=<2>").html).toContain("&amp;b=&lt;2&gt;");
  });
});
