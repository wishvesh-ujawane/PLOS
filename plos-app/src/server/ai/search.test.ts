import { describe, expect, it } from "vitest";
import { excerptAround, rankByWords, searchWords } from "./search";

describe("searchWords", () => {
  it("keeps the words that say something, singular", () => {
    expect(searchWords("What are my morning workouts?")).toEqual(["morning", "workout"]);
    expect(searchWords("100% _sure_")).toEqual(["100", "sure"]);
  });
  it("falls back to common words when there's nothing else", () => {
    expect(searchWords("who is she")).toEqual(["who", "is", "she"]);
    expect(searchWords("  ?! ")).toEqual([]);
  });
});

describe("rankByWords", () => {
  it("puts texts with more of the words first and leaves out the rest", () => {
    const texts = ["Likes tea", "Workouts at noon", "Prefers a morning workout"];
    expect(rankByWords(texts, (t) => t, searchWords("morning workouts"))).toEqual([
      "Prefers a morning workout",
      "Workouts at noon",
    ]);
  });
});

describe("excerptAround", () => {
  it("cuts a long text around the first match", () => {
    const text = `${"filler ".repeat(80)}the passport arrived today ${"filler ".repeat(80)}`;
    const cut = excerptAround(text, ["passport"], 120);
    expect(cut).toContain("the passport arrived");
    expect(cut.length).toBeLessThanOrEqual(122);
    expect(cut.startsWith("…") && cut.endsWith("…")).toBe(true);
    expect(excerptAround("A short day.", ["day"])).toBe("A short day.");
  });
});
