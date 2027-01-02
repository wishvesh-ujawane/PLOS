import { describe, expect, it, vi } from "vitest";
import type { ApiClient } from "~/lib/api/client";
import { migrate, outboxStore } from "~/lib/store/database";
import { changeFor, type QueueAction } from "~/lib/sync/registry";
import { createSyncEngine, type QueuedChange } from "~/lib/sync/outbox";
import { memoryDb } from "~/tests/memory-db";
import {
  deleteMessage,
  isLongNote,
  LONG_NOTE_REASON,
  noteChunks,
  noteText,
  rowTitle,
  startOf,
  titleFrom,
  tooLong,
} from "./long-note";
import { captureToInbox, deleteInboxItem, setInboxState } from "./offline";
import { inboxItemSchema, type InboxItem } from "./schemas";
import { convertBlocked, withWaitingInbox } from "./waiting";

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

describe("long notes (PRD FR-INB-01, FR-MOB-04)", () => {
  // Made up: 100,000 characters over many lines, with spaces at both ends.
  const long = `  ${"Buy a tent and a map.\n".repeat(5000)}`.slice(0, 100_000);

  it("keeps all of a waiting capture, which is never shown as cut", () => {
    const capture = queued(captureToInbox, { content: long });
    expect(capture.body).toEqual({ content: long });
    const [row] = withWaitingInbox([], "NEW", [capture]);
    expect(row).toMatchObject({ content: long, truncated: false, waiting: true });
    // Long all the same: its row ends with "…" and it can't become a task or project.
    expect(row && isLongNote(row)).toBe(true);
    expect(row && rowTitle(row).endsWith("…")).toBe(true);
  });

  it("switches off To task and To project idea for a long note, with the reason", () => {
    const [waiting] = withWaitingInbox([], "NEW", [queued(captureToInbox, { content: long })]);
    const server = { ...item("a"), truncated: true, waiting: false };
    for (const row of [waiting, server]) {
      expect(row && convertBlocked(row, true)).toBe(LONG_NOTE_REASON);
      expect(row && convertBlocked(row, false)).toBe(LONG_NOTE_REASON);
    }
    const short = { ...item("b"), waiting: false };
    expect(convertBlocked(short, true)).toBeUndefined();
    expect(convertBlocked(short, false)).toBe("Needs a connection");
    const [unsent] = withWaitingInbox([], "NEW", [queued(captureToInbox, { content: "Short" })]);
    expect(unsent && convertBlocked(unsent, true)).toBe("Waiting to sync");
  });

  it("knows a long note from the server by `truncated`, also when its start is short", () => {
    const start = { ...item("a"), content: "A".repeat(499), truncated: true };
    expect(isLongNote(start)).toBe(true);
    expect(isLongNote({ ...item("b"), content: "A".repeat(500) })).toBe(false);
    expect(isLongNote({ ...item("c"), content: "A".repeat(501) })).toBe(true);
    expect(rowTitle({ ...start, content: "Only a start" })).toBe("Only a start…");
    expect(rowTitle(item("d"))).toBe("Made-up d");
  });

  it("names a long note by its first 80 characters in the queue", () => {
    const start = "Buy a tent and a map. ".repeat(4).slice(0, 80).trimEnd();
    for (const change of [
      queued(captureToInbox, { content: long }),
      queued(setInboxState, { id: "a", content: long, state: "PARKED" }),
      queued(deleteInboxItem, { id: "a", content: long }),
    ]) {
      expect(change.label.endsWith(`: ${start}…`)).toBe(true);
    }
    expect(queued(captureToInbox, { content: "Call the bank" }).label).toBe("Inbox: Call the bank");
    expect(startOf("   Call the bank  ", 80)).toBe("Call the bank");
  });

  it("says that deleting takes the whole note, and that a chat's quote stays", () => {
    expect(deleteMessage({ content: "x", truncated: true })).toContain("the whole note");
    expect(deleteMessage({ content: "x" })).toBe(
      "This can't be undone. A chat reply that quoted it stays until you delete that chat.",
    );
  });

  it("refuses more than 100,000 characters without cutting", () => {
    expect(tooLong(long)).toBeNull();
    expect(tooLong(`${long}${"x".repeat(1234)}`)).toBe(
      "Keep it under 100,000 characters. This is 1,234 over.",
    );
  });

  it("shows the start and why the rest is missing, then all of it", () => {
    const note = { content: "The start", truncated: true };
    const state = { online: true, failed: false };
    expect(noteText(note, "The start and the rest", state)).toEqual({
      text: "The start and the rest",
      missing: null,
    });
    expect(noteText(note, undefined, { online: false, failed: true })).toEqual({
      text: "The start…",
      missing: "offline",
    });
    expect(noteText(note, undefined, state).missing).toBe("loading");
    expect(noteText(note, undefined, { online: true, failed: true }).missing).toBe("failed");
    // A capture made on this phone is whole.
    expect(noteText({ content: long, truncated: false }, undefined, state)).toEqual({
      text: long,
      missing: null,
    });
  });

  it("draws a long note in pieces that hold all of it", () => {
    const lines = noteChunks(long);
    expect(lines.length).toBeGreaterThan(50);
    expect(Math.max(...lines.map((c) => c.length))).toBeLessThanOrEqual(1500);
    expect(lines.join("\n")).toBe(long);
    // Blank lines and a line longer than a piece, with no space or only emoji.
    expect(noteChunks("one\n\n\ntwo", 5).join("\n")).toBe("one\n\n\ntwo");
    expect(noteChunks("alpha beta gamma", 8)).toEqual(["alpha ", "beta ", "gamma"]);
    expect(noteChunks("a😀😀😀", 4)).toEqual(["a😀", "😀😀"]);
    expect(noteChunks("")).toEqual([""]);
  });

  it("makes a one-line title for a task or project", () => {
    expect(titleFrom("Plan the trip:\n  tent, map ")).toBe("Plan the trip: tent, map");
  });
});

describe("Inbox answers (API §7.6)", () => {
  it("reads items with and without `truncated`", () => {
    expect(inboxItemSchema.parse({ ...item("a"), truncated: true }).truncated).toBe(true);
    // Saved by an older version of the app.
    expect(inboxItemSchema.parse(item("a"))).toEqual(item("a"));
  });
});

describe("a capture queued by an older app version", () => {
  it("is still sent, as it was written", async () => {
    const db = memoryDb();
    await migrate(db);
    const store = outboxStore(db);
    // As version 0.1.x saved it: the whole text as the label.
    await store.add({
      action: captureToInbox.name,
      method: "POST",
      path: "/api/inbox",
      body: { content: "Renew the passport" },
      label: "Inbox: Renew the passport",
      createsId: "tmp_00000000-0000-4000-8000-000000000001",
      idempotencyKey: "old",
      createdAt: AT,
    });
    const request = vi.fn(async () => ({ data: item("new"), meta: undefined }));
    const engine = createSyncEngine({
      store,
      api: () => ({ request }) as unknown as ApiClient,
      now: () => new Date(AT),
      uuid,
    });

    await expect(engine.flush()).resolves.toEqual({ status: "done" });
    expect(request).toHaveBeenCalledWith(
      "/api/inbox",
      expect.objectContaining({
        method: "POST",
        body: { content: "Renew the passport" },
        idempotencyKey: "old",
      }),
    );
    expect(await store.list()).toEqual([]);
  });
});
