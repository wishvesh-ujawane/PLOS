import { describe, expect, it } from "vitest";
import type { QueuedChange } from "~/lib/sync/outbox";
import { withWaitingEdits } from "~/lib/sync/overlay";
import { changeFor, type QueueAction } from "~/lib/sync/registry";
import { editGoal, goalEdits, setCriterionMet, withWaitingCriteria, type Goal } from "./schemas";

const AT = "2026-12-18T10:00:00.000Z";
let n = 0;
function queued<I>(action: QueueAction<I>, input: I): QueuedChange {
  return {
    ...changeFor(action, input, () => "u").change,
    id: ++n,
    idempotencyKey: `k${n}`,
    createdAt: AT,
    attempts: 0,
    nextAttemptAt: null,
    issue: null,
  };
}

const goal: Goal = {
  id: "g1",
  title: "Run 10 km",
  description: null,
  pillarId: null,
  horizon: "MEDIUM",
  targetDate: null,
  measure: "MANUAL",
  unit: "km",
  targetValue: 10,
  currentValue: 4,
  progress: 40,
  habitId: null,
  businessKpiId: null,
  healthMetric: null,
  criteria: [{ id: "c1", text: "Finish a race", metAt: null }],
  completedAt: null,
  archivedAt: null,
  status: "ON_TRACK",
};

describe("goals offline (PRD FR-MOB-04)", () => {
  it("shows progress and done edits made on this phone", () => {
    const rows = withWaitingEdits(
      [goal],
      [
        queued(editGoal, { id: "g1", title: "Run 10 km", patch: { currentValue: 6 } }),
        queued(editGoal, { id: "g1", title: "Run 10 km", patch: { completed: true } }),
      ],
      goalEdits,
    );
    expect(rows[0]).toMatchObject({ currentValue: 6, progress: 40, waiting: true });
    expect(rows[0]?.completedAt).not.toBeNull();
  });

  it("ticks and unticks criteria, with the time it was ticked", () => {
    const ticked = withWaitingCriteria(
      [goal],
      [queued(setCriterionMet, { id: "c1", text: "x", met: true })],
    );
    expect(ticked[0]?.criteria[0]?.metAt).toBe(AT);
    const undone = withWaitingCriteria(ticked, [
      queued(setCriterionMet, { id: "c1", text: "x", met: false }),
    ]);
    expect(undone[0]?.criteria[0]?.metAt).toBeNull();
  });
});
