import { describe, expect, it } from "vitest";
import { parseClock, validateReplan, type AiReplanChange, type ReplanBlock } from "./replan";

const block = (
  id: string,
  start: number,
  end: number,
  over: Partial<ReplanBlock> = {},
): ReplanBlock => ({
  id,
  title: id,
  startMin: start,
  endMin: end,
  kind: "PERSONAL",
  movable: true,
  locked: false,
  done: false,
  taskId: null,
  ...over,
});

const day: ReplanBlock[] = [
  block("ritual", 360, 420, { movable: false, kind: "RITUAL" }),
  block("focus", 540, 720, { kind: "DEEP_WORK" }),
  block("lunch", 720, 780, { kind: "MEAL" }),
  block("walk", 1080, 1140, { kind: "BREAK" }),
  block("done", 1140, 1170, { done: true }),
  block("locked", 1200, 1230, { locked: true }),
];
const tasks = [
  { id: "t1", title: "Write report", minutes: 45 },
  { id: "t2", title: "Call plumber", minutes: 15 },
];
const move = (blockId: string, start: string, end: string): AiReplanChange => ({
  type: "move",
  blockId,
  start,
  end,
  reason: "Better time",
});
const place = (taskId: string, start: string, end = "00:00"): AiReplanChange => ({
  type: "place",
  taskId,
  start,
  end,
  reason: "Fits",
});

describe("parseClock", () => {
  it("reads 24-hour times on the 5-minute grid", () => {
    expect(parseClock("09:30")).toBe(570);
    expect(parseClock("9:32")).toBe(570);
    expect(parseClock("24:00")).toBe(1440);
    expect(parseClock("25:00")).toBeNull();
    expect(parseClock("9.30")).toBeNull();
  });
});

describe("validateReplan", () => {
  it("keeps valid moves and placements, with before and after", () => {
    const changes = validateReplan(
      day,
      tasks,
      [move("walk", "17:00", "18:00"), place("t1", "09:00", "11:00"), place("t2", "16:00")],
      { fromMin: 0 },
    );
    expect(changes).toEqual([
      expect.objectContaining({
        type: "move",
        blockId: "walk",
        fromStart: 1080,
        startMin: 1020,
        endMin: 1080,
      }),
      // The task keeps its own 45 minutes, inside the focus block.
      expect.objectContaining({
        type: "place",
        taskId: "t1",
        startMin: 540,
        endMin: 585,
        containerId: "focus",
        kind: "DEEP_WORK",
      }),
      expect.objectContaining({
        type: "place",
        taskId: "t2",
        startMin: 960,
        endMin: 975,
        containerId: null,
        kind: "FLEX",
      }),
    ]);
  });

  it("never moves fixed, locked or finished blocks", () => {
    expect(
      validateReplan(
        day,
        tasks,
        [
          move("ritual", "05:00", "06:00"),
          move("locked", "21:00", "21:30"),
          move("done", "21:00", "21:30"),
          move("ghost", "21:00", "21:30"),
        ],
        { fromMin: 0 },
      ),
    ).toEqual([]);
  });

  it("drops changes that overlap or start before now", () => {
    expect(
      validateReplan(
        day,
        tasks,
        [
          move("walk", "12:30", "13:30"),
          place("t2", "12:15"),
          move("lunch", "13:00", "14:00"),
          place("t1", "15:00"),
        ],
        { fromMin: 14 * 60 },
      ),
    ).toEqual([expect.objectContaining({ type: "place", taskId: "t1", startMin: 900 })]);
  });

  it("places each task once and ignores unknown tasks", () => {
    expect(
      validateReplan(
        day,
        tasks,
        [place("t2", "16:00"), place("t2", "16:30"), place("zz", "17:00")],
        {
          fromMin: 0,
        },
      ),
    ).toHaveLength(1);
  });

  it("keeps everything inside waking hours", () => {
    const awake = { startMin: 8 * 60, endMin: 23 * 60 + 30 };
    expect(
      validateReplan(
        day,
        tasks,
        [
          move("walk", "06:30", "07:30"),
          place("t1", "23:15"),
          place("t2", "07:30"),
          place("t2", "16:00"),
        ],
        { fromMin: 0, awake },
      ),
    ).toEqual([expect.objectContaining({ type: "place", taskId: "t2", startMin: 960 })]);
  });

  it("applies the placement rules to the AI's choices", () => {
    const workout = { id: "w", title: "Morning workout", minutes: 30 };
    const call = { id: "c", title: "Call parents", minutes: 15, pillarKey: "RELATIONSHIPS" };
    expect(
      validateReplan(
        day,
        [workout, call],
        [place("w", "16:00"), place("c", "09:00"), place("w", "08:00"), place("c", "16:00")],
        { fromMin: 0 },
      ),
    ).toEqual([
      expect.objectContaining({ taskId: "w", startMin: 480, kind: "EXERCISE" }),
      expect.objectContaining({ taskId: "c", startMin: 960, containerId: null }),
    ]);
  });
});
