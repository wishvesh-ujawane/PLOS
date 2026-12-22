import { describe, expect, it } from "vitest";
import type { QueuedChange } from "~/lib/sync/outbox";
import { changeFor } from "~/lib/sync/registry";
import { parseTime } from "~/features/shell/time";
import { checkHabitForm, formFromHabit } from "./form";
import { isHabitDone, setHabitDone, waitingTicks } from "./schemas";

const tick = (id: string, date: string, done: boolean, n: number): QueuedChange => ({
  ...changeFor(setHabitDone, { id, title: "Walk", date, done }, () => "u").change,
  id: n,
  idempotencyKey: `k${n}`,
  createdAt: "2026-12-18T10:00:00.000Z",
  attempts: 0,
  nextAttemptAt: null,
  issue: null,
});

describe("habit ticks offline (PRD FR-MOB-04)", () => {
  it("sends a tick as PUT and an untick as DELETE, and shows the latest one", () => {
    const on = tick("h1", "2026-12-18", true, 1);
    expect([on.method, on.path, on.body]).toEqual(["PUT", "/api/habits/h1/logs/2026-12-18", {}]);
    const ticks = waitingTicks([
      on,
      tick("h1", "2026-12-18", false, 2),
      tick("h2", "2026-12-17", true, 3),
    ]);
    expect([...ticks]).toEqual([
      ["h1:2026-12-18", false],
      ["h2:2026-12-17", true],
    ]);
  });
});

describe("habit days after midnight, offline", () => {
  // Fetched on the 18th, when it was done; it's now the 19th.
  const habit = { id: "h1", doneToday: true };
  const on = (day: string, ticks = new Map<string, boolean>()) =>
    isHabitDone(habit, day, "2026-12-18", ticks, new Set(["h1:2026-12-17"]));

  it("keeps yesterday's tick on yesterday", () => {
    expect([on("2026-12-17"), on("2026-12-18"), on("2026-12-19")]).toEqual([true, true, false]);
  });

  it("shows this phone's own tick first", () => {
    const ticks = new Map([
      ["h1:2026-12-18", false],
      ["h1:2026-12-19", true],
    ]);
    expect([on("2026-12-18", ticks), on("2026-12-19", ticks)]).toEqual([false, true]);
  });
});

describe("habit form", () => {
  it("reads times like 7:30 and 19.05", () => {
    expect([parseTime(""), parseTime("7:30"), parseTime("19.05"), parseTime("25:00")]).toEqual([
      null,
      450,
      1145,
      Number.NaN,
    ]);
  });

  it("builds the body with sorted days and no empty extras", () => {
    const form = { ...formFromHabit(null), title: "Walk", daysOfWeek: [5, 1], time: "7:30" };
    expect(checkHabitForm(form)).toEqual({
      ok: true,
      body: {
        title: "Walk",
        description: null,
        pillarId: null,
        daysOfWeek: [1, 5],
        timeMin: 450,
        workModes: [],
        ritualType: null,
      },
    });
  });

  it("names the fields to fix", () => {
    expect(checkHabitForm({ ...formFromHabit(null), title: "" })).toEqual({
      ok: false,
      fields: { title: "Enter a title." },
    });
    expect(checkHabitForm({ ...formFromHabit(null), title: "A", time: "later" })).toEqual({
      ok: false,
      fields: { time: "Use a time like 7:30 or 19:00." },
    });
  });
});
