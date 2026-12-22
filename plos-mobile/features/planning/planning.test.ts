import { describe, expect, it } from "vitest";
import type { QueuedChange } from "~/lib/sync/outbox";
import { changeFor, type QueueAction } from "~/lib/sync/registry";
import { changedBlock, checkBlockForm, formFromBlock } from "./form";
import { completeBlock, editBlock, withWaitingBlocks } from "./offline";
import type { Block } from "./schemas";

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

const block = (id: string, startMin: number): Block => ({
  id,
  date: "2026-12-18",
  startMin,
  endMin: startMin + 60,
  title: `Block ${id}`,
  kind: "DEEP_WORK",
  movable: true,
  locked: false,
  done: false,
  source: "TEMPLATE",
  taskId: null,
  habitId: null,
  projectId: null,
  notes: null,
  task: null,
  overlapsWith: [],
  containerId: null,
});

describe("plan blocks offline (PRD FR-MOB-04)", () => {
  it("shows ticks and edits at once, in time order", () => {
    const rows = withWaitingBlocks(
      [block("a", 540), block("b", 600)],
      [
        queued(completeBlock, { id: "a", title: "A" }),
        queued(editBlock, {
          id: "b",
          title: "B",
          patch: { startMin: 480, endMin: 510, title: "Early" },
        }),
      ],
    );
    expect(rows.map((r) => [r.id, r.title, r.startMin, r.done, r.waiting])).toEqual([
      ["b", "Early", 480, false, true],
      ["a", "Block a", 540, true, true],
    ]);
  });
});

describe("block form", () => {
  it("starts at the next quarter hour for an hour", () => {
    expect(formFromBlock(null, 7 * 60 + 5)).toMatchObject({ start: "7:15", end: "8:15" });
  });

  it("checks times and the title", () => {
    const form = { title: "Write", kind: "DEEP_WORK" as const, start: "9:00", end: "10:30" };
    expect(checkBlockForm(form)).toEqual({
      ok: true,
      body: { title: "Write", kind: "DEEP_WORK", startMin: 540, endMin: 630 },
    });
    expect(checkBlockForm({ ...form, end: "8:00" })).toEqual({
      ok: false,
      fields: { end: "End after the start, on the same day." },
    });
    expect(checkBlockForm({ ...form, start: "soon" }).ok).toBe(false);
    expect(checkBlockForm({ ...form, title: " " })).toMatchObject({ ok: false });
  });
});

describe("editing a block", () => {
  it("sends only what changed, with both times when either did", () => {
    const body = { title: "Focus", kind: "DEEP_WORK" as const, startMin: 540, endMin: 600 };
    expect(changedBlock(body, ["title"])).toEqual({ title: "Focus" });
    expect(changedBlock(body, ["end"])).toEqual({ startMin: 540, endMin: 600 });
  });
});
