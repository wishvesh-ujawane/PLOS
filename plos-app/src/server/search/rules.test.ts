import { describe, expect, it } from "vitest";
import { excerptOf, matching, mergeDays, runSources, titleOf, type SearchSource } from "./rules";

describe("matching", () => {
  it("asks for every word, in any field, ignoring case", () => {
    expect(matching(["tax", "form"], ["title", "notes"])).toEqual(
      ["tax", "form"].map((word) => ({
        OR: [
          { title: { contains: word, mode: "insensitive" } },
          { notes: { contains: word, mode: "insensitive" } },
        ],
      })),
    );
  });
});

describe("titleOf", () => {
  it("flattens lines and cuts long text", () => {
    expect(titleOf("  first\n\nsecond ")).toBe("first second");
    const long = titleOf("x".repeat(200));
    expect(long).toHaveLength(80);
    expect(long.endsWith("…")).toBe(true);
  });
});

describe("excerptOf", () => {
  it("is null without a body", () => {
    expect(excerptOf(["tax"], null, "  ")).toBeNull();
  });

  it("shows the text around the match", () => {
    const text = `${"filler ".repeat(60)}the tax form`;
    expect(excerptOf(["tax"], text)).toContain("tax form");
  });
});

describe("mergeDays", () => {
  it("joins the two records of a day and keeps the five newest days", () => {
    const rows = [1, 2, 3, 4, 5, 6].map((n) => ({ day: `2026-01-0${n}`, text: `day ${n}` }));
    const merged = mergeDays([...rows, { day: "2026-01-06", text: "more" }]);
    expect(merged).toHaveLength(5);
    expect(merged[0]).toEqual({ day: "2026-01-06", text: "day 6 more" });
    expect(merged.at(-1)?.day).toBe("2026-01-02");
  });
});

describe("runSources", () => {
  const hit = (id: string) => ({ id, title: id, excerpt: null, href: `/x?item=${id}` });
  const source = (type: string, ids: string[], onFind = () => {}): SearchSource => ({
    type,
    group: `${type}s`,
    find: async () => {
      onFind();
      return ids.map(hit);
    },
  });
  const broken = (type: string): SearchSource => ({
    type,
    group: `${type}s`,
    find: () => Promise.reject(new Error("boom")),
  });

  it("keeps the order of the sources, five results each, and fills the gaps", async () => {
    const ids = ["1", "2", "3", "4", "5", "6"];
    const { results, partial } = await runSources(
      [source("task", ids), source("goal", ["g"])],
      "u",
      ["x"],
      () => {},
    );
    expect(partial).toBe(false);
    expect(results.map((r) => r.id)).toEqual(["1", "2", "3", "4", "5", "g"]);
    expect(results.at(-1)).toMatchObject({
      type: "goal",
      group: "goals",
      pillarKey: null,
      mark: null,
    });
  });

  it("finishes the first half before it starts the second", async () => {
    const log: string[] = [];
    const slow: SearchSource = {
      type: "a",
      group: "as",
      find: async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        log.push("a done");
        return [];
      },
    };
    await runSources([slow, source("b", [], () => log.push("b start"))], "u", ["x"], () => {});
    expect(log).toEqual(["a done", "b start"]);
  });

  it("leaves out a kind that fails and says so", async () => {
    const failed: string[] = [];
    const { results, partial } = await runSources(
      [source("task", ["t"]), broken("habit"), source("chat", ["c"])],
      "u",
      ["x"],
      (type) => failed.push(type),
    );
    expect(partial).toBe(true);
    expect(failed).toEqual(["habit"]);
    expect(results.map((r) => r.type)).toEqual(["task", "chat"]);
  });

  it("fails when no kind could be searched", async () => {
    await expect(runSources([broken("a"), broken("b")], "u", ["x"], () => {})).rejects.toThrow(
      "boom",
    );
  });
});
