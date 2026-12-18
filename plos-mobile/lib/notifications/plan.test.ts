import { describe, expect, it } from "vitest";
import { fireMinute, istInstant, planReminders, type ReminderInputs } from "./plan";

// Friday 18 Dec 2026, 06:00 IST. Made-up data throughout.
const NOW = new Date("2026-12-18T00:30:00.000Z");
const QUIET = { startMin: 1350, endMin: 390 };

const inputs = (patch: Partial<ReminderInputs> = {}): ReminderInputs => ({
  now: NOW,
  quiet: QUIET,
  push: {},
  checkedInToday: false,
  reviewFinalThisWeek: false,
  checkupsDueOn: [],
  keyDates: [],
  medications: [],
  recordedToday: new Set(),
  ...patch,
});

const keys = (input: ReminderInputs) => planReminders(input).map((r) => r.key);
const on = (timeMin: number) => ({ enabled: true, timeMin });

describe("when a scheduled reminder fires (FR-NOT-04)", () => {
  it("at its time, or when quiet hours end inside the send window", () => {
    expect(fireMinute(1300, QUIET)).toBe(1300);
    expect(fireMinute(360, QUIET)).toBe(390);
    // 23:00 is quiet until midnight, where the server's window also ends.
    expect(fireMinute(1380, QUIET)).toBeNull();
    expect(fireMinute(1380, { startMin: 0, endMin: 0 })).toBe(1380);
  });

  it("at IST wall-clock time", () => {
    expect(istInstant("2026-12-18", 390).toISOString()).toBe("2026-12-18T01:00:00.000Z");
  });
});

describe("planning the phone's reminders (ARCHITECTURE §19.6)", () => {
  it("sets push types only, a week ahead, and never a time already past", () => {
    expect(keys(inputs())).toEqual([]);
    const brief = keys(inputs({ push: { MORNING_BRIEF: on(390) } }));
    expect(brief).toHaveLength(7);
    expect(brief[0]).toBe("MORNING_BRIEF:2026-12-18");
    expect(brief[6]).toBe("MORNING_BRIEF:2026-12-24");
    const later = keys(
      inputs({ now: new Date("2026-12-18T02:00:00.000Z"), push: { MORNING_BRIEF: on(390) } }),
    );
    expect(later[0]).toBe("MORNING_BRIEF:2026-12-19");
    expect(keys(inputs({ push: { MORNING_BRIEF: { enabled: false, timeMin: 390 } } }))).toEqual([]);
  });

  it("skips tonight's check-in once it's logged", () => {
    const push = { EVENING_CHECKIN: on(1260) };
    expect(keys(inputs({ push }))[0]).toBe("EVENING_CHECKIN:2026-12-18");
    expect(keys(inputs({ push, checkedInToday: true }))[0]).toBe("EVENING_CHECKIN:2026-12-19");
  });

  it("reminds of the weekly review on Sunday, unless this week's is final", () => {
    const push = { WEEKLY_REVIEW: on(1080) };
    expect(keys(inputs({ push }))).toEqual(["WEEKLY_REVIEW:2026-12-20"]);
    expect(keys(inputs({ push, reviewFinalThisWeek: true }))).toEqual([]);
  });

  it("reminds of checkups 14 and 3 days before and on the day, and key dates on their lead days", () => {
    expect(
      keys(inputs({ push: { CHECKUP: on(540) }, checkupsDueOn: ["2026-12-21", "2027-03-01"] })),
    ).toEqual(["CHECKUP:2026-12-18", "CHECKUP:2026-12-21"]);
    expect(
      keys(
        inputs({
          push: { KEY_DATE: on(540) },
          keyDates: [{ nextOccurrence: "2026-12-22", leadDays: [1] }],
        }),
      ),
    ).toEqual(["KEY_DATE:2026-12-21", "KEY_DATE:2026-12-22"]);
  });

  it("reminds of each dose not yet recorded, quiet hours or not", () => {
    const medications = [
      {
        id: "m1",
        timesMin: [480, 1380],
        daysOfWeek: [],
        startDate: "2026-12-01",
        endDate: "2026-12-19",
        active: true,
      },
    ];
    const planned = planReminders(
      inputs({
        push: { MEDICATION: { enabled: true, timeMin: null } },
        medications,
        recordedToday: new Set(["m1@480"]),
      }),
    );
    expect(planned.map((r) => r.key)).toEqual([
      "MEDICATION:2026-12-18:m1@1380",
      "MEDICATION:2026-12-19:m1@480",
      "MEDICATION:2026-12-19:m1@1380",
    ]);
    expect(planned[0]?.at.toISOString()).toBe("2026-12-18T17:30:00.000Z");
    expect(keys(inputs({ medications }))).toEqual([]);
  });
});
