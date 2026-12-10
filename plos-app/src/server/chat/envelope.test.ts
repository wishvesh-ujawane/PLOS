import { describe, expect, it } from "vitest";
import { ActionBlockSplitter, detectPillars, parseActionBlock } from "./envelope";

function run(chunks: string[]) {
  const splitter = new ActionBlockSplitter();
  const shown = chunks.map((c) => splitter.push(c)).join("");
  const { tail, block } = splitter.finish();
  return { shown: shown + tail, block };
}

describe("ActionBlockSplitter", () => {
  const reply =
    'Sure, adding it.\n\n```actions\n[{"type":"task.create","payload":{"title":"Call"}}]\n```';

  it("hides the actions block however the stream is chunked", () => {
    for (const size of [1, 2, 3, 7, 11, reply.length]) {
      const chunks = reply.match(new RegExp(`[\\s\\S]{1,${size}}`, "g")) ?? [];
      expect(run(chunks)).toEqual({
        shown: "Sure, adding it.\n\n",
        block: '[{"type":"task.create","payload":{"title":"Call"}}]',
      });
    }
  });

  it("passes ordinary code fences and backticks through", () => {
    expect(run(["Use `", "`` to fence", " code."])).toEqual({
      shown: "Use ``` to fence code.",
      block: null,
    });
  });
});

describe("parseActionBlock", () => {
  it("keeps well-formed actions, at most 5", () => {
    const many = JSON.stringify(
      Array.from({ length: 7 }, (_, i) => ({
        type: "idea.create",
        payload: { text: `Idea ${i}` },
      })),
    );
    expect(parseActionBlock(many)).toHaveLength(5);
  });

  it("ignores malformed blocks and items", () => {
    expect(parseActionBlock("not json")).toEqual([]);
    expect(parseActionBlock(null)).toEqual([]);
    expect(
      parseActionBlock('[{"type":"task.create"},{"type":"idea.create","payload":{"text":"x"}}]'),
    ).toEqual([{ type: "idea.create", payload: { text: "x" } }]);
  });
});

describe("detectPillars", () => {
  it("finds the pillars a question is about", () => {
    expect(detectPillars("How much did I spend on dining?")).toEqual(["FINANCE"]);
    expect(detectPillars("My sleep has been bad and work is stressful")).toEqual([
      "HEALTH",
      "CAREER",
      "MIND",
    ]);
    expect(detectPillars("Hello")).toEqual([]);
  });
});
