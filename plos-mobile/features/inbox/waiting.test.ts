import { describe, expect, it } from "vitest";
import { changeFor, type QueueAction } from "~/lib/sync/registry";
import type { QueuedChange } from "~/lib/sync/outbox";
import { captureToInbox, deleteInboxItem, setInboxState } from "./offline";
import type { InboxItem } from "./schemas";
import { withWaitingInbox } from "./waiting";

const AT = "2026-12-18T10:00:00.000Z";
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;

function queued<I>(action: QueueAction<I>, input: I): QueuedChange {
  const { change } = changeFor(action, input, uuid);
  return {
    ...change,
    id: ++n,
    idempotencyKey: uuid(),
    createdAt: AT,
    attempts: 0,
    nextAttemptAt: null,
    issue: null,
  };
}

const item = (id: string, state: InboxItem["state"] = "NEW"): InboxItem => ({
  id,
  content: `Made-up ${id}`,
  state,
  createdAt: "2026-12-17T10:00:00.000Z",
});

describe("Inbox with waiting changes (ARCHITECTURE §19.5)", () => {
  it("shows captures at the top of New, newest first, marked as waiting", () => {
    const first = queued(captureToInbox, { content: "First" });
    const second = queued(captureToInbox, { content: "Second" });
    const rows = withWaitingInbox([item("a")], "NEW", [first, second]);
    expect(rows.map((r) => [r.content, r.waiting])).toEqual([
      ["Second", true],
      ["First", true],
      ["Made-up a", false],
    ]);
    expect(rows[0]?.id).toBe(second.createsId);
    expect(withWaitingInbox([], "PARKED", [first])).toEqual([]);
  });

  it("moves parked items out of New and keeps them, waiting, where they belong", () => {
    const park = queued(setInboxState, { id: "a", content: "Made-up a", state: "PARKED" });
    expect(withWaitingInbox([item("a"), item("b")], "NEW", [park]).map((r) => r.id)).toEqual(["b"]);
    const back = queued(setInboxState, { id: "c", content: "Made-up c", state: "PARKED" });
    expect(withWaitingInbox([item("c", "PARKED")], "PARKED", [back])).toEqual([
      { ...item("c", "PARKED"), waiting: true },
    ]);
  });

  it("hides deleted items, including a capture deleted before it was sent", () => {
    const capture = queued(captureToInbox, { content: "Oops" });
    const removeCapture = queued(deleteInboxItem, {
      id: capture.createsId as string,
      content: "Oops",
    });
    const removeA = queued(deleteInboxItem, { id: "a", content: "Made-up a" });
    expect(
      withWaitingInbox([item("a"), item("b")], "NEW", [capture, removeCapture, removeA]),
    ).toEqual([{ ...item("b"), waiting: false }]);
  });
});
