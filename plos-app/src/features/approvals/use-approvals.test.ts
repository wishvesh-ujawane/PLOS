import { describe, expect, it } from "vitest";
import { eyebrowFor, libraryLink, type Approval } from "./use-approvals";

const proposal = (kind: string): Approval => ({
  id: "a1",
  kind: "ACTION",
  type: "note.create",
  approvalType: "TASK",
  title: "Made-up",
  proposal: { kind, title: "Made-up" },
  reason: null,
  source: { type: "INBOX", id: "n1", link: "/inbox" },
  expiresAt: "2030-01-14T00:00:00.000Z",
  createdAt: "2030-01-07T00:00:00.000Z",
});

describe("notes and decisions in Approvals (B-09)", () => {
  it("names what would be created", () => {
    expect(eyebrowFor(proposal("NOTE"))).toBe("New note");
    expect(eyebrowFor(proposal("DECISION"))).toBe("New decision");
  });

  it("links to the Library item an approval made, and to nothing else", () => {
    expect(libraryLink({ type: "note", id: "n1" })).toBe("/library?item=n1");
    expect(libraryLink({ type: "task", id: "t1" })).toBeNull();
    expect(libraryLink(null)).toBeNull();
  });
});
