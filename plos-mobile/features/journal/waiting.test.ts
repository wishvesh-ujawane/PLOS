import { describe, expect, it } from "vitest";
import type { QueuedChange } from "~/lib/sync/outbox";
import { documentWithWaiting } from "./waiting";

const save = (path: string, body: unknown, id = 1): QueuedChange => ({
  id,
  action: "dailyEntry.save",
  method: "PUT",
  path,
  body,
  label: "Daily check-in",
  createsId: null,
  idempotencyKey: `key-${id}`,
  createdAt: "2026-12-18T10:00:00.000Z",
  attempts: 0,
  nextAttemptAt: null,
  issue: null,
});

describe("documents with unsent saves (ARCHITECTURE §19.5)", () => {
  const path = "/api/daily-entries/2026-12-18";
  const saved = { did: "Server text", mood: 3, updatedAt: "v1" };
  const empty = { did: null as string | null, mood: null as number | null, updatedAt: "" };

  it("lays this phone's saves over the saved answer, without their version field", () => {
    const shown = documentWithWaiting(
      saved,
      path,
      [
        save(path, { did: "Phone text", expectedUpdatedAt: "v1" }),
        save("/api/daily-entries/2026-12-17", { did: "Other day" }, 2),
      ],
      empty,
    );
    expect(shown).toEqual({
      value: { did: "Phone text", mood: 3, updatedAt: "v1" },
      waiting: true,
      basedOn: "v1",
    });
  });

  it("starts from empty when the server has nothing yet, and leaves a quiet day alone", () => {
    expect(documentWithWaiting(null, path, [save(path, { mood: 4 })], empty).value).toEqual({
      ...empty,
      mood: 4,
    });
    expect(documentWithWaiting(saved, path, [], empty)).toEqual({
      value: saved,
      waiting: false,
      basedOn: null,
    });
    expect(documentWithWaiting(null, path, [], empty)).toEqual({
      value: null,
      waiting: false,
      basedOn: null,
    });
  });
});
