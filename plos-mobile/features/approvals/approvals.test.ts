import { describe, expect, it } from "vitest";
import type { QueuedChange } from "~/lib/sync/outbox";
import { changeFor } from "~/lib/sync/registry";
import { decideApproval, withWaitingApprovals } from "./offline";
import { expiry } from "./schemas";

const queued = (input: Parameters<typeof decideApproval.build>[0], id: number): QueuedChange => ({
  ...changeFor(decideApproval, input, () => "00000000-0000-4000-8000-000000000001").change,
  id,
  idempotencyKey: `k${id}`,
  createdAt: "2026-12-18T10:00:00.000Z",
  attempts: 0,
  nextAttemptAt: null,
  issue: null,
});

describe("approvals offline (PRD FR-MOB-04)", () => {
  it("sends AI actions and memories to their own endpoints, with an edited payload only on approve", () => {
    const approve = queued(
      { id: "a1", kind: "ACTION", title: "T", decision: "approve", editedPayload: { title: "T2" } },
      1,
    );
    expect([approve.path, approve.body]).toEqual([
      "/api/ai-actions/a1/approve",
      { editedPayload: { title: "T2" } },
    ]);
    const memory = queued({ id: "m1", kind: "MEMORY", title: "M", decision: "reject" }, 2);
    expect([memory.path, memory.body]).toEqual(["/api/memories/m1/reject", {}]);
  });

  it("hides approvals decided on this phone", () => {
    const waiting = [queued({ id: "a1", kind: "ACTION", title: "T", decision: "reject" }, 1)];
    expect(withWaitingApprovals([{ id: "a1" }, { id: "a2" }], waiting)).toEqual([{ id: "a2" }]);
  });

  it("says when an approval expires", () => {
    const now = new Date("2026-12-18T06:00:00.000Z");
    expect(expiry("2026-12-18T18:00:00.000Z", now)).toEqual({ label: "Expires today", soon: true });
    expect(expiry("2026-12-25T06:00:00.000Z", now)).toEqual({
      label: "Expires in 7 days",
      soon: false,
    });
  });
});
