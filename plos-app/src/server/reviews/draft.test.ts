import { describe, expect, it } from "vitest";
import { changedText, parseDraft, pendingDraft } from "./draft";

/** D-30: finalising writes only what the owner changed in the review. */
const start = { nowText: "Walking twice", targetText: "Run 5k", nextText: null };

describe("changedText", () => {
  it("leaves out the fields still as they were pre-filled", () => {
    expect(changedText(start, start, false)).toEqual({});
    expect(changedText({ ...start, nextText: "Buy shoes" }, start, true)).toEqual({
      nextText: "Buy shoes",
    });
  });

  it("keeps a field the owner cleared in the review", () => {
    expect(changedText({ ...start, targetText: null }, start, false)).toEqual({ targetText: null });
  });

  it("for a draft without its starting text, a later edit on the pillar wins", () => {
    expect(changedText(start, undefined, true)).toEqual({});
    expect(changedText(start, undefined, false)).toEqual(start);
  });
});

describe("the stored draft", () => {
  it("keeps the starting text, and drafts from before it still parse", () => {
    const draft = { ...pendingDraft(new Date(0)), startedFrom: { p1: start } };
    expect(parseDraft(JSON.parse(JSON.stringify(draft)))?.startedFrom).toEqual({ p1: start });
    expect(parseDraft(pendingDraft(new Date(0)))?.startedFrom).toBeUndefined();
  });
});
