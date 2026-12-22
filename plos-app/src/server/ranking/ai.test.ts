import { describe, expect, it } from "vitest";
import { applyWording, carryWording } from "./ai";
import type { RankedItem } from "./rules";

/** D-32: AI wording survives a re-rank only while what it says is still true. */
const item = (over: Partial<RankedItem> = {}): RankedItem => ({
  candidateKey: "task:a",
  kind: "TASK",
  refId: "a",
  title: "Renew the passport",
  pillarKey: null,
  score: 1,
  reason: "Due today",
  firstStep: "Open it",
  effortMin: 15,
  reasonSource: "RULE",
  dueDate: "2026-12-22",
  linkUrl: "/tasks",
  why: [],
  ...over,
});

const worded = applyWording(
  [item()],
  [{ candidateKey: "task:a", reason: "It's due today", firstStep: "Find the form" }],
);

describe("carryWording", () => {
  it("keeps the wording while title, due date and rule reason are the same", () => {
    const again = carryWording([item({ score: 2 })], worded);
    expect(again[0]).toMatchObject({ reason: "It's due today", reasonSource: "AI", score: 2 });
    expect(carryWording([item()], again)[0]!.reasonSource).toBe("AI");
  });

  it("drops it once the due date or the rule's reason changed", () => {
    const moved = item({ dueDate: "2026-12-29", reason: "Due in 7 days" });
    expect(carryWording([moved], worded)[0]).toEqual(moved);
    const raised = item({ reason: "Due today · P1 priority" });
    expect(carryWording([raised], worded)[0]).toEqual(raised);
  });
});
