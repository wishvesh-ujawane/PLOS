import { describe, expect, it } from "vitest";
import { istInstant, planReminders, reminderChanges, type ReminderInputs } from "./plan";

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

/** What a phone holding nothing would set. */
const keys = (input: ReminderInputs) =>
  reminderChanges(planReminders(input), [], input.now).set.map((r) => r.key);
const on = (timeMin: number) => ({ enabled: true, timeMin });

describe("when a scheduled reminder fires (FR-NOT-04)", () => {
  const first = (timeMin: number, quiet = QUIET) =>
    planReminders(inputs({ quiet, push: { MORNING_BRIEF: on(timeMin) } }))
      .find((r) => !r.keepOnly)
      ?.at.toISOString();

  it("at its time, or when quiet hours end if it falls inside them", () => {
    // 21:40, outside quiet hours.
    expect(first(1300)).toBe("2026-12-18T16:10:00.000Z");
    // 6:00 waits until 6:30 the same day; 23:00 until 6:30 the next morning.
    expect(first(360)).toBe("2026-12-18T01:00:00.000Z");
    expect(first(1380)).toBe("2026-12-19T01:00:00.000Z");
    expect(first(1380, { startMin: 0, endMin: 0 })).toBe("2026-12-18T17:30:00.000Z");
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

describe("changing the reminders the phone holds", () => {
  // 6:40 IST: the 6:30 brief is due, but Android hasn't shown it yet.
  const now = new Date("2026-12-18T01:10:00.000Z");
  const plan = (patch: Partial<ReminderInputs> = {}) =>
    planReminders(inputs({ now, push: { MORNING_BRIEF: on(390) }, ...patch }));
  const held = (reminders: ReturnType<typeof plan>) =>
    reminders.map(({ key, at }) => ({ key, at }));

  it("leaves a due reminder and unchanged ones alone", () => {
    const before = held(planReminders(inputs({ push: { MORNING_BRIEF: on(390) } })));
    expect(reminderChanges(plan(), before, now)).toEqual({ cancel: [], set: [] });
  });

  it("lets go of a due one after the send window, and of types turned off", () => {
    const before = [{ key: "MORNING_BRIEF:2026-12-18", at: istInstant("2026-12-18", 390) }];
    const later = new Date("2026-12-18T04:00:00.000Z");
    expect(reminderChanges(plan({ now: later }), before, later).cancel).toEqual([before[0]?.key]);
    expect(reminderChanges(plan({ push: {} }), before, now).cancel).toEqual([before[0]?.key]);
  });

  it("sets a changed time again and never sets a past one", () => {
    const moved = plan({ push: { MORNING_BRIEF: on(480) } });
    const change = reminderChanges(moved, held(plan()), now);
    expect(change.cancel).toEqual([]);
    expect(change.set[0]).toMatchObject({
      key: "MORNING_BRIEF:2026-12-18",
      at: istInstant("2026-12-18", 480),
    });
    expect(reminderChanges(plan(), [], now).set[0]?.key).toBe("MORNING_BRIEF:2026-12-19");
  });

  it("keeps last night's shifted reminder, but doesn't bring back one that was dropped", () => {
    // 5:00 IST: yesterday's 23:00 check-in waits for 6:30.
    const early = new Date("2026-12-17T23:30:00.000Z");
    const night = planReminders(inputs({ now: early, push: { EVENING_CHECKIN: on(1380) } }));
    const waiting = { key: "EVENING_CHECKIN:2026-12-17", at: istInstant("2026-12-18", 390) };
    expect(reminderChanges(night, [waiting], early).cancel).toEqual([]);
    // Dropped yesterday because the day was checked in: it stays dropped.
    expect(reminderChanges(night, [], early).set.map((r) => r.key)).not.toContain(waiting.key);
  });

  it("replaces a held reminder whose time can't be read", () => {
    const tomorrow = { key: "MORNING_BRIEF:2026-12-19", at: null };
    expect(reminderChanges(plan(), [tomorrow], now).set.map((r) => r.key)).toContain(tomorrow.key);
  });
});
