import { describe, expect, it, vi } from "vitest";
import { withChange } from "~/features/shared/edits";
import {
  formFromPillar,
  NO_DRAFT,
  pillarBody,
  toDecide,
  unsavedPillars,
  type PillarForm,
} from "./form";
import type { ReviewPillar } from "./hooks";

// Only types come from the hooks file; its provider needs the phone.
vi.mock("./hooks", () => ({}));

const row = (over: Partial<ReviewPillar> = {}): ReviewPillar => ({
  id: "rp1",
  pillarId: "p1",
  pillarKey: "HEALTH",
  name: "Health",
  score: 6,
  nowText: "Walking twice a week",
  targetText: null,
  nextText: null,
  summary: null,
  updatedAt: "2026-12-20T10:00:00.000Z",
  ...over,
});
const draft = {
  aiDraft: { pillars: [{ pillarKey: "HEALTH" as const, summary: "A steady week.", next: null }] },
};
const none = { aiDraft: null };
/** Answers typed over the row as it was first shown. */
const typed = (change: Partial<PillarForm>) => withChange(NO_DRAFT, formFromPillar(row()), change);

describe("saving a pillar on Continue", () => {
  it("sends only the changed answers, against the version they started from", () => {
    expect(pillarBody(none, row(), typed({ score: 7, nextText: " Add a swim " }))).toEqual({
      score: 7,
      nextText: "Add a swim",
      expectedUpdatedAt: "2026-12-20T10:00:00.000Z",
    });
    expect(pillarBody(none, row(), typed({ nowText: "" }))).toMatchObject({ nowText: null });
  });

  it("sends nothing when nothing changed", () => {
    expect(pillarBody(none, row(), NO_DRAFT)).toBeNull();
    expect(pillarBody(none, row(), typed({ score: 6 }))).toBeNull();
  });

  it("leaves out an answer that changed elsewhere until the owner picks", () => {
    const draftNow = typed({ nowText: "Mine", score: 7 });
    const newer = row({ nowText: "Theirs", updatedAt: "2026-12-20T11:00:00.000Z" });
    expect(toDecide(newer, draftNow)).toEqual(["nowText"]);
    expect(pillarBody(none, newer, draftNow)).toEqual({
      score: 7,
      expectedUpdatedAt: "2026-12-20T11:00:00.000Z",
    });
  });

  it("keeps the AI summary the owner read, once", () => {
    expect(pillarBody(draft, row(), NO_DRAFT)).toMatchObject({ summary: "A steady week." });
    expect(pillarBody(draft, row({ summary: "A steady week." }), NO_DRAFT)).toBeNull();
  });
});

describe("answers not saved yet", () => {
  it("finds pillars whose answers differ from the saved ones", () => {
    const pillars = [row(), row({ id: "rp2", pillarId: "p2", pillarKey: "MIND" })];
    expect(
      unsavedPillars({ pillars }, { p1: typed({ score: 6 }), p2: typed({ score: 3 }) }).map(
        (p) => p.pillarId,
      ),
    ).toEqual(["p2"]);
  });
});
