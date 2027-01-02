import { describe, expect, it } from "vitest";
import { actionsFrom, needsReview, quoted, sortSchema, suggestionKey, unseen } from "./sort-rules";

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

  it.each(["body", "options", "reasoning", "expected"])("reads a decision's %s", (field) => {
    expect(needsReview("TASK", { title: "Made-up", [field]: "The surgery comes first" })).toBe(
      true,
    );
  });
});

describe("sortSchema", () => {
  const empty = { tasks: [], ideas: [], people: [], memories: [] };
  const tasks = (n: number) => Array.from({ length: n }, (_, i) => ({ title: `Made-up ${i}` }));

  it("keeps a long answer", () => {
    const sorted = sortSchema.parse({ ...empty, tasks: tasks(25) });
    expect(sorted.tasks).toHaveLength(25);
    expect(sorted.more).toBe(false);
  });

  it("drops a bad item and keeps the rest", () => {
    const sorted = sortSchema.parse({
      ...empty,
      tasks: [...tasks(24), { pillar: "HOME" }, "nonsense", null],
      people: [{ name: "" }, { name: "Asha Example", relationship: 3 }],
    });
    expect(sorted.tasks).toHaveLength(24);
    expect(sorted.people).toEqual([{ name: "Asha Example", relationship: null }]);
  });

  it("keeps an item with an unknown label, never looser than the owner would see", () => {
    const sorted = sortSchema.parse({
      tasks: [{ title: "Made-up", pillar: "Chores" }],
      memories: [{ kind: "FACT", content: "Likes early starts", sensitivity: "private" }],
    });
    expect(sorted.tasks).toEqual([{ title: "Made-up", pillar: null }]);
    expect(sorted.memories[0]).toMatchObject({
      pillar: null,
      salience: 3,
      sensitivity: "PERSONAL",
    });
  });

  it("says there may be more when a list was full, and cuts it to the limit", () => {
    const sorted = sortSchema.parse({ ...empty, tasks: tasks(45) });
    expect(sorted.tasks).toHaveLength(40);
    expect(sorted.more).toBe(true);
    expect(
      sortSchema.parse({ ...empty, ideas: Array.from({ length: 20 }, () => ({ text: "x" })) }).more,
    ).toBe(true);
  });

  it("refuses an answer it can't use at all, so the AI is asked again", () => {
    for (const bad of [undefined, "text", {}, { tasks: "none" }, { tasks: [{ name: "x" }] }]) {
      expect(sortSchema.safeParse(bad).success).toBe(false);
    }
  });

  it("has nothing but tasks, ideas, people, memories, notes and decisions", () => {
    const sorted = sortSchema.parse({ ...empty, actions: [{ type: "task.delete" }] });
    expect(sorted).toEqual({ ...empty, notes: [], decisions: [], more: false });
  });

  it("gives notes and decisions their own limits", () => {
    const items = (n: number) => Array.from({ length: n }, (_, i) => ({ title: `Made-up ${i}` }));
    const sorted = sortSchema.parse({ notes: items(12), decisions: items(9) });
    expect(sorted.notes).toHaveLength(10);
    expect(sorted.decisions).toHaveLength(9);
    expect(sorted.more).toBe(true);
    expect(sortSchema.parse({ notes: items(9) }).more).toBe(false);
  });

  it("keeps an item whose text is too long or unreadable, without that text", () => {
    const sorted = sortSchema.parse({
      notes: [{ title: "Made-up", body: "x".repeat(100_001) }, { title: "x".repeat(201) }],
      decisions: [{ title: "Made-up", reasoning: "bad\u0000text", options: 3 }],
    });
    expect(sorted.notes).toEqual([{ title: "Made-up" }]);
    expect(sorted.decisions).toEqual([
      { title: "Made-up", reasoning: null, options: null, expected: undefined },
    ]);
  });
});

describe("quoted", () => {
  const note = "We decided to rent one more year, because moving costs too much.\nOr: buy a van";

  it("keeps the owner's own words, whatever the case and punctuation", () => {
    expect(quoted("Because moving costs too much!", note)).toBe("Because moving costs too much!");
    expect(quoted("rent one more year; buy a van", note)).toBe("rent one more year\nbuy a van");
  });

  it("leaves out what the note doesn't say", () => {
    for (const invented of [
      "Moving is too expensive",
      "because moving costs too little",
      "ent one more year",
      "!!",
      "",
      null,
      undefined,
    ]) {
      expect(quoted(invented, note), String(invented)).toBeNull();
    }
    expect(quoted("moving costs too much\nthe landlord is kind", note)).toBe(
      "moving costs too much",
    );
  });
});

describe("unseen", () => {
  const task = (title: string) => ({ type: "task.create" as const, payload: { title } });
  const person = (name: string, relationship?: string) => ({
    type: "person.create" as const,
    payload: { name, ...(relationship ? { relationship } : {}) },
  });

  it("suggests the same task or person once, across parts and within one", () => {
    const already = [suggestionKey("task.create", { title: "Book the campsite" })];
    expect(
      unseen(
        [
          task("book  the Campsite"),
          person("Asha Example", "Sister"),
          person("asha example"),
          task("Asha Example"),
        ],
        already,
      ),
    ).toEqual([person("Asha Example", "Sister"), task("Asha Example")]);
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
    expect(actionsFrom(sorted, "")).toEqual([
      { type: "task.create", payload: { title: "Book the campsite", pillarKey: "HOME" } },
      { type: "idea.create", payload: { text: "A made-up podcast" } },
      { type: "person.create", payload: { name: "Asha Example" } },
    ]);
  });

  it("turns decisions and notes into Library items, with no reason of the AI's own", () => {
    const text = "We decided to rent one more year because moving costs too much";
    const sorted = sortSchema.parse({
      decisions: [
        {
          title: "Rent one more year",
          body: text,
          pillar: "HOME",
          options: "Move this spring",
          reasoning: "moving costs too much",
          expected: null,
        },
      ],
      notes: [{ title: "Made-up know-how", body: "Water it weekly", pillar: null }],
    });
    expect(actionsFrom(sorted, text)).toEqual([
      {
        type: "note.create",
        payload: {
          kind: "DECISION",
          title: "Rent one more year",
          body: text,
          reasoning: "moving costs too much",
          pillarKey: "HOME",
        },
      },
      {
        type: "note.create",
        payload: { kind: "NOTE", title: "Made-up know-how", body: "Water it weekly" },
      },
    ]);
  });

  it("leaves out product advice", () => {
    const sorted = sortSchema.parse({
      tasks: [{ title: "Buy shares of Example Ltd" }],
      notes: [{ title: "Made-up", body: "Buy shares of Example Ltd" }],
    });
    expect(actionsFrom(sorted, "")).toEqual([]);
  });
});
