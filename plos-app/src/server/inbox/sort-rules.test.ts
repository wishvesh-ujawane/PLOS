import { describe, expect, it } from "vitest";
import { actionsFrom, sortSchema } from "./sort-rules";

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
