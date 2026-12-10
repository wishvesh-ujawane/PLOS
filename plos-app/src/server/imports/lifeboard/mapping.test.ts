import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { lifeBoardHash, LifeBoardFormatError, mapLifeBoard, planNotices } from "./mapping";

const fixture = () =>
  JSON.parse(
    readFileSync(join(process.cwd(), "tests", "fixtures", "lifeboard", "backup.json"), "utf8"),
  ) as Record<string, unknown>;
const TODAY = "2026-12-10";

describe("mapLifeBoard (FR-ONB-02)", () => {
  const plan = mapLifeBoard(fixture(), TODAY);

  it("maps areas to pillars by name, rounding scores into 1-10", () => {
    expect(plan.pillars.map((p) => [p.areaName, p.key, p.score])).toEqual([
      ["Health", "HEALTH", 6],
      ["Job", "CAREER", 7],
      ["Side income", "BUSINESS", 4],
      ["Finances", "FINANCE", 6],
      ["Family", "RELATIONSHIPS", 8],
      ["Learning", "LEARNING", 3],
    ]);
    expect(plan.pillars[3]).toMatchObject({ nowText: null, targetText: "Emergency fund" });
    expect(plan.skipped.unmatchedAreas).toEqual(["Gardening"]);
  });

  it("maps focus, journal, visions, projects and both lists", () => {
    expect(plan.focus).toEqual({
      text: "Ship the test app to ten users",
      why: "Prove the idea before building more",
      startDate: "2026-11-01",
    });
    expect(plan.journal).toEqual([
      {
        date: "2026-11-27",
        oneThing: "Write the landing page",
        done: true,
        did: "Wrote half",
        offTrack: null,
      },
      {
        date: "2026-11-29",
        oneThing: "Plan the week",
        done: false,
        did: null,
        offTrack: "Too many meetings",
      },
    ]);
    expect(plan.visions).toEqual([
      { title: "A test house by the lake", icon: "🏠", targetDate: "2030-06-01" },
    ]);
    expect(plan.projects.map((p) => [p.title, p.stage])).toEqual([
      ["Test app", "FOCUS"],
      ["Example blog", "PARKED"],
      ["Odd stage", "IDEA"],
    ]);
    expect(plan.inbox).toEqual([
      { content: "Try the new test café", state: "NEW", date: "2026-11-20" },
      { content: "Learn the example language", state: "PARKED", date: null },
    ]);
  });

  it("keeps the latest weekly check per week and maps areas by id first", () => {
    expect(plan.reviews.map((r) => [r.weekStart, r.date])).toEqual([
      ["2026-11-16", "2026-11-22"],
      ["2026-11-23", "2026-11-29"],
    ]);
    expect(plan.reviews[0]!.pillars).toEqual([
      {
        key: "HEALTH",
        score: 5,
        nowText: "Two walks",
        targetText: "Walk daily",
        nextText: "Walk three times",
      },
      { key: "CAREER", score: 6, nowText: null, targetText: null, nextText: null },
    ]);
  });

  it("drops photos and counts damaged items, never storing image data", () => {
    expect(plan.skipped).toMatchObject({ photos: 1, invalidItems: 2 });
    expect(JSON.stringify(plan)).not.toContain("base64");
    expect(planNotices(plan)).toEqual([
      "1 vision photo isn't imported. Add it again on the Vision board.",
      `"Gardening" doesn't match a free pillar, so it is skipped.`,
      "2 items are damaged in the file and skipped.",
    ]);
  });

  it("uses today when the start date is missing; same content, same hash", () => {
    const data = { ...fixture(), startDate: "soon" };
    expect(mapLifeBoard(data, TODAY).focus?.startDate).toBe(TODAY);
    expect(lifeBoardHash(mapLifeBoard(fixture(), TODAY))).toBe(lifeBoardHash(plan));
  });

  it("refuses files that aren't a Life-Board backup", () => {
    expect(() => mapLifeBoard({ holdings: [] }, TODAY)).toThrow(LifeBoardFormatError);
    expect(() => mapLifeBoard([], TODAY)).toThrow("It has no life areas.");
    expect(() => mapLifeBoard({ areas: Array(51).fill({ name: "x" }) }, TODAY)).toThrow(
      "more items",
    );
  });
});
