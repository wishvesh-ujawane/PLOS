import { describe, expect, it } from "vitest";
import { actionsFrom, needsReview, sortSchema } from "./sort-rules";

describe("needsReview", () => {
  it("holds back anything about money, health or people", () => {
    for (const type of ["MONEY", "HEALTH", "PEOPLE"] as const) {
      expect(needsReview(type, { title: "Made-up" })).toBe(true);
    }
    expect(needsReview("TASK", { title: "Book the campsite" })).toBe(false);
  });

  // The action's own type calls these plain tasks; the risk rules know more words.
  it.each(["Visit the hospital", "Renew the insurance", "Clear the debt"])(
    "holds back the task %s",
    (title) => {
      expect(needsReview("TASK", { title })).toBe(true);
    },
  );

  it("reads an idea's text and the pillar", () => {
    expect(needsReview("TASK", { text: "Ask the bank about it" })).toBe(true);
    expect(needsReview("TASK", { title: "Made-up", pillarKey: "RELATIONSHIPS" })).toBe(true);
    expect(needsReview("TASK", { title: "Made-up", pillarKey: "FINANCE" })).toBe(true);
  });
});

describe("actionsFrom", () => {
  it("turns tasks, ideas and people into actions", () => {
    const sorted = sortSchema.parse({
      tasks: [{ title: "Book the campsite", pillar: "HOME" }],
      ideas: [{ text: "A made-up podcast" }],
      people: [{ name: "Asha Example", relationship: null }],
      memories: [],
    });
    expect(actionsFrom(sorted)).toEqual([
      { type: "task.create", payload: { title: "Book the campsite", pillarKey: "HOME" } },
      { type: "idea.create", payload: { text: "A made-up podcast" } },
      { type: "person.create", payload: { name: "Asha Example" } },
    ]);
  });

  it("leaves out product advice", () => {
    const sorted = sortSchema.parse({
      tasks: [{ title: "Buy shares of Example Ltd" }],
      ideas: [],
      people: [],
      memories: [],
    });
    expect(actionsFrom(sorted)).toEqual([]);
  });
});
