import { describe, expect, it, vi } from "vitest";
import type { QueuedChange } from "./outbox";
import { createAcceptedTracker, createWaitingList } from "./waiting";

const change = (id: number): QueuedChange => ({
  id,
  action: "inbox.create",
  method: "POST",
  path: "/api/inbox",
  body: { content: `Made-up ${id}` },
  label: `Inbox: Made-up ${id}`,
  createsId: null,
  idempotencyKey: `key-${id}`,
  createdAt: "2026-12-18T10:00:00.000Z",
  attempts: 0,
  nextAttemptAt: null,
  issue: null,
});

describe("waiting changes for screens (ARCHITECTURE §19.5)", () => {
  it("reads the queue, tells listeners, and coalesces a burst of reloads", async () => {
    let queue = [change(1)];
    const read = vi.fn(async () => queue);
    const list = createWaitingList(read);
    const listener = vi.fn();
    list.subscribe(listener);

    await list.reload();
    expect(list.get()).toEqual([change(1)]);

    queue = [change(1), change(2)];
    await Promise.all([list.reload(), list.reload(), list.reload()]);
    expect(read).toHaveBeenCalledTimes(3);
    expect(list.get()).toHaveLength(2);
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it("keeps the last list when the queue can't be read", async () => {
    let fail = false;
    const list = createWaitingList(async () => {
      if (fail) throw new Error("locked");
      return [change(1)];
    });
    await list.reload();
    fail = true;
    await list.reload();
    expect(list.get()).toEqual([change(1)]);
  });

  it("sees accepted changes once the queue is shorter than when the send started", () => {
    const accepted = createAcceptedTracker();
    const base = { online: true, sending: false, waiting: 2, issues: 0, lastSyncedAt: null };
    expect(accepted({ ...base, sending: true })).toBe(false);
    // The send ends before the runner counts the queue again.
    expect(accepted({ ...base, sending: false })).toBe(false);
    expect(accepted({ ...base, waiting: 0 })).toBe(true);
    // Discarding an issue outside a send isn't a server change.
    expect(accepted({ ...base, waiting: 1 })).toBe(false);
    // A send that was refused leaves the queue as it was.
    expect(accepted({ ...base, waiting: 1, sending: true })).toBe(false);
    expect(accepted({ ...base, waiting: 1 })).toBe(false);
  });
});
