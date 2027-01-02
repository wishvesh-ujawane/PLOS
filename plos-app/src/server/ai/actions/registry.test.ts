import { describe, expect, it } from "vitest";
import { getAction } from "./registry";

const noteCreate = getAction("note.create")!;
const parse = (payload: Record<string, unknown>) => noteCreate.schema.safeParse(payload);
const group = (payload: Record<string, unknown>) =>
  noteCreate.approvalType(noteCreate.schema.parse({ kind: "NOTE", title: "Made-up", ...payload }));

describe("note.create (B-09)", () => {
  it("takes a note or a decision, under the Library's limits", () => {
    const decision = {
      kind: "DECISION",
      title: "Rent one more year",
      reasoning: "Moving costs too much",
      options: null,
    };
    expect(parse(decision).success).toBe(true);
    for (const bad of [
      { title: "No kind" },
      { kind: "RESOURCE", title: "Made-up" },
      { kind: "NOTE", title: " " },
      { kind: "NOTE", title: "x".repeat(201) },
      { kind: "NOTE", title: "Made-up", body: "x".repeat(100_001) },
      { kind: "DECISION", title: "Made-up", reasoning: "x".repeat(10_001) },
      { kind: "NOTE", title: "Made-up", pillarKey: "CHORES" },
      { kind: "NOTE", title: "Made-up", url: "https://example.test" },
    ]) {
      expect(parse(bad).success, JSON.stringify(bad).slice(0, 80)).toBe(false);
    }
  });

  it("is about money, health or people when its words or pillar say so", () => {
    expect(group({})).toBe("TASK");
    expect(group({ body: "Pay the deposit first" })).toBe("MONEY");
    expect(group({ pillarKey: "FINANCE" })).toBe("MONEY");
    expect(group({ body: "Sore back after sitting", pillarKey: "HEALTH" })).toBe("HEALTH");
    expect(group({ reasoning: "The doctor advised it" })).toBe("HEALTH");
    expect(group({ pillarKey: "RELATIONSHIPS", body: "Pay the deposit" })).toBe("PEOPLE");
  });
});
