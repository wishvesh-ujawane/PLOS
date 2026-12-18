import { describe, expect, it } from "vitest";
import type { QueuedChange } from "~/lib/sync/outbox";
import { changeFor } from "~/lib/sync/registry";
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
