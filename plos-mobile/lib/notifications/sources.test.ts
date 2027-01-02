import { describe, expect, it, vi } from "vitest";
import type { ApiClient } from "~/lib/api/client";
import { planReminders } from "./plan";
import { readReminderInputs } from "./sources";

// Friday 18 Dec 2026, 06:00 IST. Made-up data.
const NOW = new Date("2026-12-18T00:30:00.000Z");

const ANSWERS: Record<string, unknown> = {
  "/api/notifications/prefs": [
    { type: "MORNING_BRIEF", channel: "PUSH", enabled: true, timeMin: 390 },
    { type: "MORNING_BRIEF", channel: "EMAIL", enabled: true, timeMin: 390 },
    { type: "APPROVALS_WAITING", channel: "PUSH", enabled: true, timeMin: 1080 },
    { type: "MEDICATION", channel: "PUSH", enabled: false, timeMin: null },
  ],
  "/api/me": { user: { quietStartMin: 1350, quietEndMin: 390, email: "owner@example.test" } },
  "/api/health/check-in/2026-12-18": { logged: true, sleepHours: null },
  "/api/reviews?limit=1": [{ weekStart: "2026-12-14", status: "FINAL" }],
  "/api/checkups": [{ nextDueOn: "2026-12-21" }, { nextDueOn: null }],
  "/api/key-dates": [
    { nextOccurrence: "2026-12-22", leadDays: [1] },
    { nextOccurrence: null, leadDays: [7] },
  ],
  "/api/medications": [
    {
      id: "m1",
      timesMin: [480],
      daysOfWeek: [],
      startDate: "2026-12-01",
      endDate: null,
      active: true,
    },
  ],
  "/api/medications/doses?date=2026-12-18": [
    { medicationId: "m1", scheduledFor: "2026-12-18T02:30:00.000Z", status: "TAKEN" },
    { medicationId: "m1", scheduledFor: "2026-12-18T14:30:00.000Z", status: null },
  ],
};

const api = apiFor(ANSWERS);

function apiFor(answers: Record<string, unknown>) {
  return {
    request: vi.fn(async (path: string, options: { schema: { parse(v: unknown): unknown } }) => ({
      data: options.schema.parse(answers[path]),
      meta: undefined,
    })),
  } as unknown as ApiClient;
}

describe("reading the reminders' inputs (ARCHITECTURE §19.6)", () => {
  it("still reminds about the check-in when only sleep was logged (FR-HLT-01)", async () => {
    // The server's answer both once the sleep has arrived and while it still
    // waits on the phone: neither counts as the day's check-in.
    for (const sleepHours of [7.5, null]) {
      const inputs = await readReminderInputs(
        apiFor({
          ...ANSWERS,
          "/api/notifications/prefs": [
            { type: "EVENING_CHECKIN", channel: "PUSH", enabled: true, timeMin: 1260 },
          ],
          "/api/health/check-in/2026-12-18": { logged: false, sleepHours },
        }),
        NOW,
      );
      expect(inputs.checkedInToday).toBe(false);
      expect(planReminders(inputs)[0]?.key).toBe("EVENING_CHECKIN:2026-12-18");
    }
  });

  it("keeps push preferences for the phone's types, and today's recorded doses by IST time", async () => {
    const inputs = await readReminderInputs(api, NOW);
    expect(inputs.push).toEqual({
      MORNING_BRIEF: { enabled: true, timeMin: 390 },
      MEDICATION: { enabled: false, timeMin: null },
    });
    expect(inputs.quiet).toEqual({ startMin: 1350, endMin: 390 });
    expect(inputs.checkedInToday).toBe(true);
    expect(inputs.reviewFinalThisWeek).toBe(true);
    expect(inputs.checkupsDueOn).toEqual(["2026-12-21"]);
    expect(inputs.keyDates).toEqual([{ nextOccurrence: "2026-12-22", leadDays: [1] }]);
    expect([...inputs.recordedToday]).toEqual(["m1@480"]);
  });
});
