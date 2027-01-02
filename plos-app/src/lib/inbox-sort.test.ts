import { describe, expect, it, vi } from "vitest";
import { BULK_DECIDE_MAX, bulkSchema } from "@/lib/validations/approval";
import type { SortResult, Suggestion } from "@/lib/validations/inbox";
import {
  acceptSuggestions,
  PART_MAX,
  sortInParts,
  splitForReview,
  splitNote,
  type SortRun,
} from "./inbox-sort";

const suggestion = (id: string, extra: Partial<Suggestion> = {}): Suggestion => ({
  id,
  kind: "ACTION",
  type: "task.create",
  title: `Made-up ${id}`,
  needsReview: false,
  ...extra,
});

const ok = async (ids: string[]) => ids.map(() => ({ ok: true }));

describe("splitNote", () => {
  const split = (text: string, max?: number) => {
    const parts = splitNote(text, max);
    expect(parts.join("")).toBe(text);
    expect(Math.max(...parts.map((p) => p.length))).toBeLessThanOrEqual(max ?? PART_MAX);
    return parts;
  };

  it("keeps a note up to the limit in one part", () => {
    expect(split("x".repeat(PART_MAX))).toHaveLength(1);
    expect(split("x".repeat(PART_MAX + 1))).toHaveLength(2);
  });

  it("sorts 65,000 characters of paragraphs in 4 parts", () => {
    const text = `${"made-up words ".repeat(70)}\n\n`.repeat(70).slice(0, 65_000);
    const parts = split(text);
    expect(parts).toHaveLength(4);
    expect(parts[0]!.endsWith("\n\n")).toBe(true);
  });

  it("breaks at a blank line, else at a line end, else at a space", () => {
    expect(split("aaaa bb\r\n\r\ncc dd\nee ff", 16)[0]).toBe("aaaa bb\r\n\r\n");
    expect(split("aaaa bbbb\ncc dd ee ff", 16)[0]).toBe("aaaa bbbb\n");
    expect(split("aaaa bbbb cccc dddd", 16)[0]).toBe("aaaa bbbb cccc ");
  });

  it("doesn't make a tiny part for a break near the start", () => {
    expect(split(`Title\n\n${"word ".repeat(10)}`, 20)[0]!.length).toBeGreaterThan(10);
  });

  it("cuts one unbroken line, and never an emoji in half", () => {
    expect(split("y".repeat(50_000))).toHaveLength(3);
    const parts = split(`abc${"😀".repeat(10)}`, 10);
    for (const part of parts) expect(part).not.toMatch(/\p{Surrogate}/u);
  });
});

describe("sortInParts", () => {
  const answer = (part: number, parts: number, more = false): SortResult => ({
    suggestions: [suggestion(`p${part}`)],
    part,
    parts,
    more,
  });
  const run = async (
    request: (part: number) => Promise<SortResult>,
    from = { part: 1, parts: null as number | null, more: false },
  ) => {
    const runs: SortRun[] = [];
    const found = vi.fn();
    await sortInParts(from, request, found, (next) => runs.push(next));
    return { runs, found };
  };

  it("asks for one part after the other and says which", async () => {
    const request = vi.fn(async (part: number) => answer(part, 3));
    const { runs, found } = await run(request);
    expect(request.mock.calls).toEqual([[1], [2], [3]]);
    expect(runs.map((r) => (r.state === "SORTING" ? `${r.part}/${r.parts}` : r.state))).toEqual([
      "1/null",
      "2/3",
      "3/3",
      "DONE",
    ]);
    // Each answer is shown as it arrives, so leaving keeps the parts already done.
    expect(found).toHaveBeenCalledTimes(3);
    expect(runs.at(-1)).toEqual({ state: "DONE", found: 1, more: false });
  });

  it("stops at a failed part and continues from there, remembering 'more'", async () => {
    const failure = new Error("unreachable");
    const request = vi.fn(async (part: number) => {
      if (part === 3) throw failure;
      return answer(part, 4, part === 1);
    });
    const first = await run(request);
    const stopped = first.runs.at(-1)!;
    expect(stopped).toEqual({ state: "STOPPED", part: 3, parts: 4, more: true, error: failure });
    expect(first.found).toHaveBeenCalledTimes(2);

    const retry = vi.fn(async (part: number) => answer(part, 4));
    if (stopped.state !== "STOPPED") return;
    const second = await run(retry, stopped);
    expect(retry.mock.calls).toEqual([[3], [4]]);
    expect(second.runs.at(-1)).toEqual({ state: "DONE", found: 1, more: true });
  });
});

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
