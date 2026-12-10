import { describe, expect, it } from "vitest";
import {
  awakeWindow,
  canMove,
  containerOf,
  findOverlaps,
  freeSegments,
  isoWeekday,
  validRange,
  workModeForDate,
  type PlanBlock,
  type WeekdayWorkModes,
} from "./planning";

const block = (
  id: string,
  start: number,
  end: number,
  over: Partial<PlanBlock> = {},
): PlanBlock => ({
  id,
  startMin: start,
  endMin: end,
  kind: "MEAL",
  movable: true,
  locked: false,
  done: false,
  taskId: null,
  ...over,
});
const MAP: WeekdayWorkModes = {
  "1": "WFO",
  "2": "WFH",
  "3": "WFO",
  "4": "WFO",
  "5": "WFH",
  "6": "SATURDAY",
  "7": "SUNDAY",
};

describe("work mode (FR-PLN-01)", () => {
  it("uses the weekday default unless the day overrides it", () => {
    expect(isoWeekday("2026-12-07")).toBe(1); // Monday
    expect(isoWeekday("2026-12-13")).toBe(7); // Sunday
    expect(workModeForDate("2026-12-08", MAP)).toBe("WFH");
    expect(workModeForDate("2026-12-12", MAP)).toBe("SATURDAY");
    expect(workModeForDate("2026-12-08", MAP, "WFO")).toBe("WFO");
  });
});

describe("ranges (FR-PLN-08)", () => {
  it("accepts 0..1440 with start before end, whole minutes only", () => {
    expect(validRange(0, 1440)).toBe(true);
    expect(validRange(0, 0)).toBe(false);
    expect(validRange(-5, 30)).toBe(false);
    expect(validRange(1400, 1445)).toBe(false);
    expect(validRange(10.5, 30)).toBe(false);
  });
});

describe("overlaps and containers (FR-PLN-04)", () => {
  it("flags blocks sharing time but not touching ones", () => {
    const out = findOverlaps([block("a", 540, 600), block("b", 570, 630), block("c", 630, 660)]);
    expect(out.get("a")).toEqual(["b"]);
    expect(out.get("b")).toEqual(["a"]);
    expect(out.has("c")).toBe(false);
  });

  it("treats a task block inside an unlinked focus block as inside it, not an overlap", () => {
    const deep = block("deep", 540, 720, { kind: "DEEP_WORK" });
    const t1 = block("t1", 540, 570, { kind: "DEEP_WORK", taskId: "task1" });
    const t2 = block("t2", 560, 600, { kind: "DEEP_WORK", taskId: "task2" });
    const meal = block("meal", 700, 760);
    expect(containerOf(t1, [deep, t1])).toBe("deep");
    const out = findOverlaps([deep, t1, t2, meal]);
    expect(out.get("t1")).toEqual(["t2"]); // tasks clash with each other
    expect(out.get("deep")).toEqual(["meal"]); // a meal isn't a task
    expect(out.get("meal")).toEqual(["deep"]);
  });

  it("only unlinked, not-done focus kinds are containers", () => {
    const task = block("t", 600, 630, { taskId: "x" });
    expect(containerOf(task, [block("m", 540, 720, { kind: "MEETING" }), task])).toBeNull();
    expect(
      containerOf(task, [block("d", 540, 720, { kind: "DEEP_WORK", done: true }), task]),
    ).toBeNull();
    expect(
      containerOf(task, [block("d", 540, 720, { kind: "DEEP_WORK", taskId: "other" }), task]),
    ).toBeNull();
    expect(containerOf(task, [block("d", 610, 720, { kind: "ADMIN" }), task])).toBeNull();
    // The smallest container wins.
    expect(
      containerOf(task, [
        block("big", 540, 720, { kind: "DEEP_WORK" }),
        block("small", 600, 660, { kind: "FLEX" }),
        task,
      ]),
    ).toBe("small");
  });
});

describe("free time (FR-PLN-06)", () => {
  const day = [
    block("ritual", 360, 420, { kind: "RITUAL" }),
    block("deep", 540, 720, { kind: "DEEP_WORK" }),
    block("task", 540, 600, { kind: "DEEP_WORK", taskId: "t" }),
    block("lunch", 720, 780),
  ];

  it("finds gaps inside the day's span and the free part of focus blocks", () => {
    expect(freeSegments(day)).toEqual([
      { startMin: 420, endMin: 540, containerId: null },
      { startMin: 600, endMin: 720, containerId: "deep" },
    ]);
  });

  it("starts from now, rounded up to 5 minutes", () => {
    expect(freeSegments(day, 641)).toEqual([{ startMin: 645, endMin: 720, containerId: "deep" }]);
    expect(freeSegments(day, 780)).toEqual([]);
  });

  it("uses 6 AM to 10 PM on an empty day", () => {
    expect(freeSegments([])).toEqual([{ startMin: 360, endMin: 1320, containerId: null }]);
  });
});

describe("waking hours", () => {
  const quiet = { startMin: 23 * 60 + 30, endMin: 7 * 60 };

  it("run from the first block (or the end of quiet hours) to the start of quiet hours", () => {
    expect(awakeWindow([{ startMin: 480 }, { startMin: 720 }], quiet)).toEqual({
      startMin: 480,
      endMin: 1410,
    });
    // A day left over from an old 6 AM template still can't start before quiet hours end.
    expect(awakeWindow([{ startMin: 360 }], quiet)).toEqual({ startMin: 420, endMin: 1410 });
    expect(awakeWindow([], quiet)).toEqual({ startMin: 420, endMin: 1410 });
  });

  it("run to midnight when quiet hours start after it", () => {
    expect(awakeWindow([{ startMin: 480 }], { startMin: 30, endMin: 420 })).toEqual({
      startMin: 480,
      endMin: 1440,
    });
  });
});

describe("moving (FR-PLN-04)", () => {
  it("locked blocks never move; AI moves only movable ones", () => {
    expect(canMove({ locked: true, movable: false }, "user")).toBe(false);
    expect(canMove({ locked: false, movable: false }, "user")).toBe(true);
    expect(canMove({ locked: false, movable: false }, "ai")).toBe(false);
    expect(canMove({ locked: false, movable: true }, "ai")).toBe(true);
  });
});
