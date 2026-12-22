import { describe, expect, it } from "vitest";
import type { QueuedChange } from "~/lib/sync/outbox";
import { changeFor, type QueueAction } from "~/lib/sync/registry";
import {
  recordKpi,
  setChecklistDone,
  withWaitingBusinessParts,
  type BusinessDetail,
} from "./schemas";

let n = 0;
function queued<I>(action: QueueAction<I>, input: I): QueuedChange {
  return {
    ...changeFor(action, input, () => "u").change,
    id: ++n,
    idempotencyKey: `k${n}`,
    createdAt: "2026-12-18T10:00:00.000Z",
    attempts: 0,
    nextAttemptAt: null,
    issue: null,
  };
}

const detail: BusinessDetail = {
  id: "b1",
  name: "Made-up Studio",
  slug: "made-up-studio",
  url: null,
  type: "SAAS",
  stage: "BUILD",
  pitch: null,
  northStarKpiId: "k1",
  revenueTarget: null,
  status: "ACTIVE",
  archivedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  checklist: [
    { id: "c1", businessId: "b1", stage: "BUILD", text: "Ship MVP", doneAt: null, sortOrder: 0 },
  ],
  kpis: [
    {
      id: "k1",
      businessId: "b1",
      name: "Signups",
      unit: "users",
      target: 100,
      sortOrder: 0,
      archivedAt: null,
      entries: [{ weekStart: "2026-12-07", value: 10 }],
    },
  ],
  profitAndLoss: [],
  projects: [],
  tasks: [],
  lastActivityAt: null,
  nextSteps: [],
};

describe("business edits offline (PRD FR-MOB-04)", () => {
  it("shows checklist ticks and this week's KPI value at once", () => {
    const shown = withWaitingBusinessParts(detail, [
      queued(setChecklistDone, { id: "c1", text: "Ship MVP", done: true }),
      queued(recordKpi, { id: "k1", name: "Signups", weekStart: "2026-12-14", value: 14 }),
      queued(recordKpi, { id: "k1", name: "Signups", weekStart: "2026-12-14", value: 15 }),
    ]);
    expect(shown.checklist[0]?.doneAt).not.toBeNull();
    expect(shown.kpis[0]?.entries).toEqual([
      { weekStart: "2026-12-07", value: 10 },
      { weekStart: "2026-12-14", value: 15 },
    ]);
  });
});
