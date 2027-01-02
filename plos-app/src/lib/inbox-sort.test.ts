import { describe, expect, it, vi } from "vitest";
import { BULK_DECIDE_MAX, bulkSchema } from "@/lib/validations/approval";
import type { Suggestion } from "@/lib/validations/inbox";
import { acceptSuggestions, splitForReview } from "./inbox-sort";

const suggestion = (id: string, extra: Partial<Suggestion> = {}): Suggestion => ({
  id,
  kind: "ACTION",
  type: "task.create",
  title: `Made-up ${id}`,
  needsReview: false,
  ...extra,
});

const ok = async (ids: string[]) => ids.map(() => ({ ok: true }));

describe("splitForReview", () => {
  it("keeps everything that needs a look out of the ready list", () => {
    const { ready, review } = splitForReview([
      suggestion("a"),
      suggestion("b", { needsReview: true }),
      suggestion("c"),
      suggestion("d", { kind: "MEMORY", needsReview: true }),
    ]);
    expect(ready.map((s) => s.id)).toEqual(["a", "c"]);
    expect(review.map((s) => s.id)).toEqual(["b", "d"]);
  });
});

describe("acceptSuggestions", () => {
  it("sends actions together and memories one at a time", async () => {
    const actions = vi.fn(ok);
    const memory = vi.fn(async () => undefined);
    const result = await acceptSuggestions(
      [suggestion("a"), suggestion("m", { kind: "MEMORY" }), suggestion("b")],
      { actions, memory },
    );
    expect(actions.mock.calls).toEqual([[["a", "b"]]]);
    expect(memory.mock.calls).toEqual([["m"]]);
    expect(result).toEqual({ accepted: 3, failed: 0 });
  });

  it("sends more than the bulk limit in groups the server accepts, and counts them all", async () => {
    const actions = vi.fn(ok);
    const many = Array.from({ length: 2 * BULK_DECIDE_MAX + 7 }, (_, i) => suggestion(`t${i}`));
    const result = await acceptSuggestions(many, { actions, memory: vi.fn() });

    expect(actions.mock.calls.map(([ids]) => ids.length)).toEqual([50, 50, 7]);
    for (const [ids] of actions.mock.calls) {
      expect(bulkSchema.safeParse({ ids, decision: "APPROVE" }).success).toBe(true);
    }
    expect(actions.mock.calls.flatMap(([ids]) => ids)).toEqual(many.map((s) => s.id));
    expect(result).toEqual({ accepted: 107, failed: 0 });
  });

  it("saves the others when one item or a whole group fails", async () => {
    const actions = vi
      .fn(ok)
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce([{ ok: false }, { ok: true }]);
    const memory = vi.fn().mockRejectedValueOnce(new Error("no")).mockResolvedValue(undefined);
    const list = [
      ...Array.from({ length: BULK_DECIDE_MAX + 2 }, (_, i) => suggestion(`t${i}`)),
      suggestion("m1", { kind: "MEMORY" }),
      suggestion("m2", { kind: "MEMORY" }),
    ];
    const result = await acceptSuggestions(list, { actions, memory });
    expect(actions).toHaveBeenCalledTimes(2);
    expect(memory).toHaveBeenCalledTimes(2);
    // The first group (50), one of the second and one memory.
    expect(result).toEqual({ accepted: 2, failed: 52 });
  });

  it("calls nothing when there is nothing to accept", async () => {
    const actions = vi.fn(ok);
    expect(await acceptSuggestions([], { actions, memory: vi.fn() })).toEqual({
      accepted: 0,
      failed: 0,
    });
    expect(actions).not.toHaveBeenCalled();
  });
});
