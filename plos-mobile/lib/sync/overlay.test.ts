import { describe, expect, it } from "vitest";
import type { QueuedChange } from "./outbox";
import { definedOnly, withWaitingEdit, withWaitingEdits, type EditRule } from "./overlay";

const edit = (path: string, body: unknown, id: number): QueuedChange => ({
  id,
  action: "thing.update",
  method: "PATCH",
  path,
  body,
  label: "Thing",
  createsId: null,
  idempotencyKey: `k${id}`,
  createdAt: "2026-12-18T10:00:00.000Z",
  attempts: 0,
  nextAttemptAt: null,
  issue: null,
});

interface Thing {
  id: string;
  title: string;
  note: string | null;
}

const rule: EditRule<Thing> = {
  action: "thing.update",
  path: /^\/api\/things\/([^/]+)$/,
  patch: (body) =>
    body !== null && typeof body === "object" ? definedOnly(body as Partial<Thing>) : null,
};

describe("waiting edits (ARCHITECTURE §19.5)", () => {
  it("applies edits in order to the items they name, and marks them", () => {
    const rows = withWaitingEdits(
      [
        { id: "a", title: "A", note: "keep" },
        { id: "b", title: "B", note: null },
      ],
      [edit("/api/things/a", { title: "A1" }, 1), edit("/api/things/a", { title: "A2" }, 2)],
      rule,
    );
    expect(rows).toEqual([
      { id: "a", title: "A2", note: "keep", waiting: true },
      { id: "b", title: "B", note: null, waiting: false },
    ]);
  });

  it("works on one item, and on none", () => {
    expect(withWaitingEdit({ id: "a", title: "A", note: null }, [], rule)).toEqual({
      id: "a",
      title: "A",
      note: null,
      waiting: false,
    });
    expect(withWaitingEdit(null, [], rule)).toBeNull();
  });

  it("drops keys an edit doesn't set", () => {
    expect(definedOnly({ a: 1, b: undefined, c: null })).toEqual({ a: 1, c: null });
  });
});
