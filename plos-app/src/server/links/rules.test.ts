import { describe, expect, it } from "vitest";
import { mergeRelations, pair, type End } from "./rules";

const note: End = { type: "note", id: "n1" };
const project: End = { type: "project", id: "p1" };

describe("pair (FR-LNK-01)", () => {
  it("stores the same order from either side", () => {
    const stored = { fromType: "note", fromId: "n1", toType: "project", toId: "p1" };
    expect(pair(note, project)).toEqual(stored);
    expect(pair(project, note)).toEqual(stored);
  });

  it("orders two of a kind by id, byte by byte like the database check", () => {
    const day = (id: string): End => ({ type: "journal", id });
    const early = day("2027-01-02");
    const late = day("2027-01-12");
    expect(pair(late, early)).toEqual(pair(early, late));
    expect(pair(late, early).fromId).toBe("2027-01-02");
    // Capitals come before small letters, as in COLLATE "C".
    expect(pair({ type: "note", id: "a" }, { type: "note", id: "B" }).fromId).toBe("B");
  });
});

describe("mergeRelations", () => {
  it("shows an item once, without Remove when the relation is also stored elsewhere", () => {
    const merged = mergeRelations(
      [
        { end: note, linkId: "l1" },
        { end: project, linkId: "l2" },
      ],
      [project, { type: "inbox", id: "i1" }],
    );
    expect(merged).toEqual([
      { end: note, linkId: "l1" },
      { end: project, linkId: null },
      { end: { type: "inbox", id: "i1" }, linkId: null },
    ]);
  });
});
