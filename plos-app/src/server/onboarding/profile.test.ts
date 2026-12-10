import { describe, expect, it } from "vitest";
import { profileOutputSchema } from "./profile";

const goal = (n: number, targetDate: unknown = null) => ({
  title: `Goal ${n}`,
  pillar: "HEALTH",
  targetDate,
});

describe("profileOutputSchema (FR-ONB-03 profile import)", () => {
  it("keeps the first 10 goals of a longer list instead of rejecting the reply", () => {
    const out = profileOutputSchema.parse({
      goals: Array.from({ length: 13 }, (_, i) => goal(i + 1)),
    });
    expect(out.goals.map((g) => g.title)).toEqual(
      Array.from({ length: 10 }, (_, i) => `Goal ${i + 1}`),
    );
  });

  it("drops invalid items and nulls bad optional fields, keeping the rest", () => {
    const out = profileOutputSchema.parse({
      memories: [
        { kind: "FACT", content: "Lives in Nagpur", salience: 3.5 },
        { kind: "OPINION", content: "Not a known kind" },
      ],
      keyDates: [
        { title: "Mahima's birthday", date: "2000-02-22", personName: "Mahima" },
        { title: "Sometime", date: "Feb" },
      ],
      goals: [goal(1, "Ongoing"), goal(2, "2027-02"), goal(3, "2027-03-31")],
      people: "none",
    });
    expect(out.memories).toEqual([{ kind: "FACT", content: "Lives in Nagpur", salience: null }]);
    expect(out.keyDates.map((k) => k.title)).toEqual(["Mahima's birthday"]);
    expect(out.goals.map((g) => g.targetDate)).toEqual([null, null, "2027-03-31"]);
    expect(out.people).toEqual([]);
  });

  it("accepts single-digit hours and nulls unreadable routine times", () => {
    const out = profileOutputSchema.parse({
      routine: {
        wake: "8:00",
        workStart: "12:00",
        workEnd: "8 PM",
        sideProjectWeekday: { start: "22:00", end: "23:30" },
      },
    });
    expect(out.routine).toMatchObject({
      wake: "08:00",
      workStart: "12:00",
      workEnd: null,
      sideProjectWeekday: { start: "22:00", end: "23:30" },
    });
  });
});
