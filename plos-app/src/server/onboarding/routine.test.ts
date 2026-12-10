import { describe, expect, it } from "vitest";
import type { RoutineInput } from "@/lib/validations/onboarding";
import { routineChanges, routineProblem, weekdaySkeleton, type ExistingBlock } from "./routine";

const h = (hours: number, minutes = 0) => hours * 60 + minutes;
const ROUTINE: RoutineInput = {
  wakeMin: h(6, 30),
  workStartMin: h(9, 30),
  workEndMin: h(18),
  sideProjectWeekday: { startMin: h(20), endMin: h(21) },
  sideProjectWeekend: null,
  quietStartMin: h(22, 30),
  quietEndMin: h(6, 30),
};
const shape = (blocks: Array<{ startMin: number; endMin: number; title: string }>) =>
  blocks.map((b) => `${b.startMin}-${b.endMin} ${b.title}`);

describe("weekdaySkeleton (FR-ONB-01 routine)", () => {
  it("builds the office day with commutes and the home day without", () => {
    expect(shape(weekdaySkeleton(ROUTINE, "WFO"))).toEqual([
      `${h(6, 30)}-${h(7, 15)} Morning ritual`,
      `${h(8, 45)}-${h(9, 30)} Commute in`,
      `${h(9, 30)}-${h(18)} Office hours`,
      `${h(18)}-${h(18, 45)} Commute home`,
      `${h(20)}-${h(21)} Side project`,
      `${h(22)}-${h(22, 30)} Evening ritual`,
    ]);
    expect(shape(weekdaySkeleton(ROUTINE, "WFH"))).toEqual([
      `${h(6, 30)}-${h(7, 15)} Morning ritual`,
      `${h(9, 30)}-${h(18)} Work`,
      `${h(20)}-${h(21)} Side project`,
      `${h(22)}-${h(22, 30)} Evening ritual`,
    ]);
  });

  it("shortens the morning before an early start and skips what doesn't fit", () => {
    const tight = { ...ROUTINE, wakeMin: h(8), workStartMin: h(8, 20), quietStartMin: h(0, 30) };
    expect(shape(weekdaySkeleton(tight, "WFO"))).toEqual([
      `${h(8)}-${h(8, 20)} Morning ritual`,
      `${h(8, 20)}-${h(18)} Office hours`,
      `${h(18)}-${h(18, 45)} Commute home`,
      `${h(20)}-${h(21)} Side project`,
    ]);
  });
});

describe("routineProblem", () => {
  it("rejects a side-project slot inside work or commute time", () => {
    expect(routineProblem(ROUTINE)).toBeNull();
    expect(
      routineProblem({ ...ROUTINE, sideProjectWeekday: { startMin: h(18, 15), endMin: h(19) } }),
    ).toEqual({ sideProjectWeekday: expect.stringContaining("overlaps") });
  });
});

describe("routineChanges", () => {
  const block = (id: string, start: number, end: number, kind: ExistingBlock["kind"]) => ({
    id,
    startMin: start,
    endMin: end,
    kind,
  });
  const existing = {
    WFH: [
      block("ritual", h(6), h(7), "RITUAL"),
      block("breakfast", h(8), h(8, 30), "MEAL"),
      block("lunch", h(12), h(13), "MEAL"),
      block("deep", h(9), h(12), "DEEP_WORK"),
      block("dinner", h(19), h(20), "MEAL"),
    ],
    WFO: [],
    SATURDAY: [
      block("long-run", h(8), h(9, 30), "EXERCISE"),
      block("brunch", h(10), h(11), "MEAL"),
    ],
    SUNDAY: [],
  };

  it("replaces routine blocks and keeps other blocks that don't overlap", () => {
    const [wfh] = routineChanges(ROUTINE, existing);
    expect(wfh).toMatchObject({ workMode: "WFH", keepIds: ["breakfast", "dinner"] });
    expect(routineChanges(ROUTINE, existing).map((c) => c.workMode)).toEqual(["WFH", "WFO"]);
  });

  it("drops kept blocks that fall before wake-up or into quiet hours", () => {
    const late = { ...ROUTINE, wakeMin: h(8, 45), workStartMin: h(12), workEndMin: h(18, 30) };
    const [wfh] = routineChanges(late, {
      ...existing,
      WFH: [
        block("workout", h(7), h(7, 45), "EXERCISE"),
        block("breakfast", h(10), h(10, 30), "MEAL"),
        block("dinner", h(19), h(20), "MEAL"),
        block("tv", h(22, 30), h(23), "PERSONAL"),
      ],
    });
    expect(wfh!.keepIds).toEqual(["breakfast", "dinner"]);
  });

  it("adds a weekend side-project slot only when given", () => {
    const changes = routineChanges(
      { ...ROUTINE, sideProjectWeekend: { startMin: h(9), endMin: h(10) } },
      existing,
    );
    expect(changes.map((c) => c.workMode)).toEqual(["WFH", "WFO", "SATURDAY", "SUNDAY"]);
    expect(changes[2]).toMatchObject({ keepIds: ["brunch"], create: [{ title: "Side project" }] });
  });
});
