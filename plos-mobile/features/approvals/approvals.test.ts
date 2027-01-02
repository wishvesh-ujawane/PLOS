import { describe, expect, it } from "vitest";
import type { QueuedChange } from "~/lib/sync/outbox";
import { changeFor } from "~/lib/sync/registry";
import { proposalFacts } from "@/features/approvals/proposal-facts";
import { createDecisionGuard, SETTLE_MS } from "./decision-guard";
import { decideApproval, withWaitingApprovals } from "./offline";
import {
  approvalSchema,
  expiry,
  eyebrowFor,
  needsReview,
  nextAfter,
  type Approval,
} from "./schemas";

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

  it("reads money, health and people proposals in full before approving (FR-APR-03)", () => {
    const types: Approval["approvalType"][] = [
      "TASK",
      "GOAL",
      "MEMORY",
      "MONEY",
      "HEALTH",
      "PEOPLE",
      "PLANNING",
    ];
    expect(types.filter((approvalType) => needsReview({ approvalType }))).toEqual([
      "MONEY",
      "HEALTH",
      "PEOPLE",
    ]);
  });

  it("goes on to the next proposal, or the one before the last", () => {
    const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(["a", "c", "gone"].map((id) => nextAfter(items, id))).toEqual(["b", "b", null]);
    expect(nextAfter([{ id: "a" }], "a")).toBeNull();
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

describe("deciding one proposal at a time", () => {
  function setup() {
    let now = 10_000;
    return {
      guard: createDecisionGuard(() => now),
      wait: (ms: number) => {
        now += ms;
      },
    };
  }

  it("ignores the second tap of a double tap, on the same proposal and on the next one", () => {
    const { guard, wait } = setup();
    expect(guard.begin("a")).toBe(true);
    wait(200);
    expect([guard.begin("a"), guard.begin("b")]).toEqual([false, false]);
    // "b" took the place of "a" on screen a little later.
    guard.moved();
    wait(SETTLE_MS - 1);
    expect(guard.begin("b")).toBe(false);
    wait(1);
    expect([guard.begin("a"), guard.begin("b")]).toEqual([false, true]);
  });

  it("lets a proposal be decided again after Undo or a failure", () => {
    const { guard, wait } = setup();
    guard.begin("a");
    guard.release("a");
    wait(SETTLE_MS);
    expect(guard.begin("a")).toBe(true);
  });
});

it("says what a sensitive proposal sets", () => {
  const proposal = { title: "Birthday", date: "2026-12-30", personName: "Made-up Asha" };
  expect(proposalFacts({ proposal }, "2026-12-22").map((f) => f.label)).toEqual(["Date", "Person"]);
});

describe("notes and decisions from sorting (B-09)", () => {
  const approval = (type: string, proposal: Record<string, unknown>) =>
    approvalSchema.parse({
      id: "a1",
      kind: "ACTION",
      type,
      approvalType: "TASK",
      title: "Made-up",
      proposal,
      reason: null,
      source: { type: "INBOX", id: "n1", link: "/inbox" },
      expiresAt: "2030-01-14T00:00:00.000Z",
      createdAt: "2030-01-07T00:00:00.000Z",
    });

  it("names them", () => {
    expect(eyebrowFor(approval("note.create", { kind: "NOTE" }))).toBe("New note");
    expect(eyebrowFor(approval("note.create", { kind: "DECISION" }))).toBe("New decision");
  });

  it("accepts a type this build doesn't know, under its group's label", () => {
    expect(eyebrowFor(approval("something.new", {}))).toBe("New task");
  });
});
