import { describe, expect, it } from "vitest";
import { excerptOf, matching, mergeDays, titleOf } from "./rules";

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
