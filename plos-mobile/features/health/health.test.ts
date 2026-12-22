import { describe, expect, it } from "vitest";
import type { QueuedChange } from "~/lib/sync/outbox";
import { changeFor } from "~/lib/sync/registry";
import { checkInChanges, formFromCheckIn, storedCheckIn } from "./check-in";
import { recordDose, withWaitingDoses, type Dose } from "./schemas";

const dose: Dose = {
  medicationId: "m1",
  name: "Vitamin D",
  dose: "1 tablet",
  scheduledFor: "2026-12-18T02:30:00.000Z",
  timeMin: 480,
  status: null,
};

describe("medicine doses offline (PRD FR-MOB-04)", () => {
  it("shows a dose recorded on this phone, for that time only", () => {
    const { change } = changeFor(
      recordDose,
      { medicationId: "m1", name: "Vitamin D", scheduledFor: dose.scheduledFor, status: "TAKEN" },
      () => "u",
    );
    const queued: QueuedChange = {
      ...change,
      id: 1,
      idempotencyKey: "k",
      createdAt: "2026-12-18T03:00:00.000Z",
      attempts: 0,
      nextAttemptAt: null,
      issue: null,
    };
    const evening = { ...dose, scheduledFor: "2026-12-18T14:30:00.000Z", timeMin: 1200 };
    expect(withWaitingDoses([dose, evening], [queued]).map((d) => [d.status, d.waiting])).toEqual([
      ["TAKEN", true],
      [null, false],
    ]);
  });
});

describe("the check-in form sends only what changed (PRD FR-HLT-01)", () => {
  const blank = formFromCheckIn(null);

  it("never clears fields the owner didn't touch, also on a day not loaded yet", () => {
    expect(
      checkInChanges({ ...blank, sleepHours: "7,5", mood: 4 }, ["sleepHours", "mood"]),
    ).toEqual({ ok: true, fields: { sleepHours: 7.5, mood: 4 } });
  });

  it("clears a field the owner emptied", () => {
    expect(checkInChanges(blank, ["steps", "workoutType"])).toEqual({
      ok: true,
      fields: { steps: null, workoutType: null },
    });
  });

  it("names the field to fix", () => {
    expect(checkInChanges({ ...blank, steps: "many" }, ["steps"])).toEqual({
      ok: false,
      errors: { steps: "Use a number." },
    });
    expect(checkInChanges({ ...blank, sleepHours: "30" }, ["sleepHours"])).toEqual({
      ok: false,
      errors: { sleepHours: "Use 0 to 24 hours." },
    });
  });

  it("matches the saved copy after a save", () => {
    const typed = { ...blank, sleepHours: "7,50", workoutType: " Run " };
    expect(storedCheckIn(typed)).toMatchObject({ sleepHours: "7.5", workoutType: "Run" });
  });
});
