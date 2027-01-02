import { describe, expect, it } from "vitest";
import { proposalFacts } from "./proposal-facts";

const facts = (proposal: Record<string, unknown>) => proposalFacts({ proposal }, "2030-01-07");

describe("proposalFacts", () => {
  it("says what a task would set, in words", () => {
    expect(
      facts({
        title: "Compare plans",
        dueDate: "2030-01-12",
        priority: "P2",
        estimateMin: 45,
        pillarKey: "FINANCE",
        notes: "Two quotes",
      }),
    ).toEqual([
      { label: "Due", value: "Sat, 12 Jan" },
      { label: "Priority", value: "P2" },
      { label: "Pillar", value: "Finance" },
      { label: "Takes", value: "45 min" },
      { label: "Notes", value: "Two quotes" },
    ]);
  });

  it("shows the days and times of habits and routine blocks", () => {
    expect(facts({ daysOfWeek: [1, 3], timeMin: 450 })).toEqual([
      { label: "Days", value: "Mon, Wed" },
      { label: "Time", value: "7:30 AM" },
    ]);
    expect(facts({ workMode: "SATURDAY", startMin: 0, endMin: 60 })).toEqual([
      { label: "Days", value: "Saturdays" },
      { label: "Time", value: "12:00 AM–1:00 AM" },
    ]);
  });

  it("shows what a decision would keep", () => {
    expect(
      facts({
        kind: "DECISION",
        title: "Rent one more year",
        body: "Stay where we are",
        options: "Move this spring",
        reasoning: "Moving costs too much",
        expected: "A calm year",
      }),
    ).toEqual([
      { label: "Text", value: "Stay where we are" },
      { label: "Other options", value: "Move this spring" },
      { label: "Reasoning", value: "Moving costs too much" },
      { label: "Expected", value: "A calm year" },
    ]);
  });

  it("leaves out ids, unknown fields and values of the wrong type", () => {
    expect(
      facts({
        goalId: "g1",
        surprise: "<b>x</b>",
        dueDate: "soon",
        pillarKey: "NOPE",
        estimateMin: "45",
        daysOfWeek: [0, 9, "1"],
        repeatRule: "NONE",
        notes: "  ",
      }),
    ).toEqual([]);
  });
});
