import { describe, expect, it } from "vitest";
import {
  afterSave,
  changedElsewhere,
  changedKeys,
  keepMine,
  openEdits,
  pick,
  withChange,
  withoutEdit,
  type Draft,
} from "./edits";

const saved = { title: "Renew passport", notes: "", days: [1, 2] };

describe("form edits", () => {
  it("lets fresh data reach untouched fields and keeps touched ones", () => {
    const edits = { title: "Renew passport today" };
    const fresh = { ...saved, title: "Passport", notes: "Bring photos" };
    expect({ ...fresh, ...openEdits(fresh, edits) }).toEqual({
      title: "Renew passport today",
      notes: "Bring photos",
      days: [1, 2],
    });
  });

  it("drops an edit that matches the saved value again, by value", () => {
    expect(openEdits(saved, { title: "Renew passport", days: [1, 2], notes: "x" })).toEqual({
      notes: "x",
    });
  });

  it("returns the same edits when nothing matches, so a render settles", () => {
    const edits = { notes: "x" };
    expect(openEdits(saved, edits)).toBe(edits);
  });

  it("sends only the changed part of a body", () => {
    const body = { title: "Renew", notes: null, pillarId: null };
    expect(pick(body, ["notes"])).toEqual({ notes: null });
    expect(changedKeys({ notes: "x" })).toEqual(["notes"]);
  });
});

describe("a field that changed elsewhere while it was edited", () => {
  type Form = typeof saved;
  const none: Draft<Form> = { edits: {}, startedFrom: {} };
  const typing = withChange(none, saved, { notes: "Mine" });

  it("asks only when the saved value moved on to something else", () => {
    expect(changedElsewhere(saved, typing)).toEqual([]);
    // Another field changed: nothing to ask, the typed one still starts from the same value.
    expect(changedElsewhere({ ...saved, title: "Newer" }, typing)).toEqual([]);
    expect(changedElsewhere({ ...saved, notes: "Theirs" }, typing)).toEqual(["notes"]);
    expect(changedElsewhere({ ...saved, notes: "Mine" }, typing)).toEqual([]);
  });

  it("keeps asking while the owner types on", () => {
    const newer = { ...saved, notes: "Theirs" };
    expect(changedElsewhere(newer, withChange(typing, newer, { notes: "Mine too" }))).toEqual([
      "notes",
    ]);
  });

  it("stops asking once one is picked, until it changes again", () => {
    const newer = { ...saved, notes: "Theirs" };
    const kept = keepMine(typing, newer, "notes");
    expect(kept.edits).toEqual({ notes: "Mine" });
    expect(changedElsewhere(newer, kept)).toEqual([]);
    expect(changedElsewhere({ ...saved, notes: "Newest" }, kept)).toEqual(["notes"]);
    expect(withoutEdit(typing, "notes").edits).toEqual({});
  });

  it("doesn't take the owner's own save for a change elsewhere", () => {
    const draft = withChange(none, saved, { title: " Renew ", notes: "a" });
    const sent = { ...saved, ...draft.edits };
    // Typed on in the title while it was being saved.
    const typedOn = withChange(draft, saved, { title: "Renew it" });
    const after = afterSave(typedOn, sent, { ...sent, title: "Renew" }, ["title"]);
    const fresh = { ...saved, title: "Renew" };
    expect(after.edits).toEqual({ title: "Renew it", notes: "a" });
    expect(changedElsewhere(fresh, after)).toEqual([]);
    // Only spaces differ from what was stored: the same text.
    expect(changedElsewhere(fresh, draft)).toEqual([]);
  });

  it("after a save takes the stored value of what was sent", () => {
    const draft = withChange(none, saved, { title: " Renew ", notes: " a " });
    const sent = { ...saved, ...draft.edits };
    const stored = { ...sent, title: "Renew", notes: "a" };
    expect(afterSave(draft, sent, stored, ["title"]).edits).toEqual({
      title: "Renew",
      notes: " a ",
    });
  });
});
