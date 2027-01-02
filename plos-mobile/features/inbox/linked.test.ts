import { describe, expect, it } from "vitest";
import type { QueuedChange } from "~/lib/sync/outbox";
import { linkedItem } from "./linked";
import { deleteInboxItem, setInboxState } from "./offline";
import type { InboxItem } from "./schemas";

const item: InboxItem = {
  id: "a1",
  content: "Made-up idea",
  state: "PARKED",
  createdAt: "2026-12-01T00:00:00.000Z",
};
const online = { online: true, status: null };

const change = (action: string, body: unknown): QueuedChange => ({
  id: 1,
  action,
  method: "PATCH",
  path: "/api/inbox/a1",
  body,
  label: "Made-up idea",
  createsId: null,
  idempotencyKey: "k",
  createdAt: item.createdAt,
  attempts: 0,
  nextAttemptAt: null,
  issue: null,
  base: null,
});

describe("the item a link names (FR-SRC-03)", () => {
  it("is taken from the list on screen", () => {
    const row = { ...item, state: "NEW" as const, waiting: false };
    expect(linkedItem("a1", "NEW", [row], undefined, [], online)).toEqual({
      status: "ready",
      row,
      view: "NEW",
    });
  });

  it("else is read by its id, and names its own list", () => {
    expect(linkedItem("a1", "NEW", [], item, [], online)).toMatchObject({
      status: "ready",
      view: "PARKED",
      row: { content: "Made-up idea" },
    });
  });

  it("follows what this phone has done to it and not sent yet", () => {
    const moved = change(setInboxState.name, { state: "NEW" });
    expect(linkedItem("a1", "NEW", [], item, [moved], online)).toMatchObject({
      view: "NEW",
      row: { waiting: true },
    });
    const deleted = change(deleteInboxItem.name, null);
    expect(linkedItem("a1", "NEW", [], item, [deleted], online)).toEqual({ status: "gone" });
  });

  it("says why it isn't there yet", () => {
    const why = (state: { online: boolean; status: number | null }) =>
      linkedItem("a1", "NEW", [], undefined, [], state).status;
    expect(why(online)).toBe("loading");
    expect(why({ online: false, status: 0 })).toBe("offline");
    expect(why({ online: true, status: 500 })).toBe("failed");
    expect(why({ online: true, status: 404 })).toBe("gone");
  });
});
