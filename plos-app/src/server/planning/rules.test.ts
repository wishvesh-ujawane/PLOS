import { describe, expect, it } from "vitest";
import { findOverlaps, type PlanBlock } from "@/lib/planning";
import {
  STARTER_TEMPLATES,
  blocksFromTemplate,
  fillDay,
  placementFits,
  taskMinutes,
  type PlacementChange,
} from "./rules";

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

describe("starter templates (FR-PLN-02)", () => {
  it("are valid, sorted and free of overlaps for every mode", () => {
    for (const [mode, drafts] of Object.entries(STARTER_TEMPLATES)) {
      const blocks = drafts.map((d, i) => block(`${mode}${i}`, d.startMin, d.endMin, d));
      expect(findOverlaps(blocks).size, mode).toBe(0);
      expect(drafts.every((d) => !(d.locked && d.movable))).toBe(true);
    }
  });
});

describe("day from template (FR-PLN-03)", () => {
  it("copies blocks in time order with their links and source", () => {
    const out = blocksFromTemplate([
      {
        id: "t2",
        startMin: 600,
        endMin: 660,
        title: "B",
        kind: "ADMIN",
        movable: true,
        locked: false,
        habitId: null,
        projectId: "p1",
      },
      {
        id: "t1",
        startMin: 360,
        endMin: 420,
        title: "A",
        kind: "RITUAL",
        movable: false,
        locked: true,
        habitId: "h1",
        projectId: null,
      },
    ]);
    expect(out.map((x) => [x.templateBlockId, x.source, x.habitId, x.projectId])).toEqual([
      ["t1", "TEMPLATE", "h1", null],
      ["t2", "TEMPLATE", null, "p1"],
    ]);
    expect(out[0]).toMatchObject({ locked: true, movable: false });
  });
});

describe("fill (FR-PLN-06, FR-PLN-10)", () => {
  const day = [
    block("ritual", 360, 420, { kind: "RITUAL", movable: false }),
    block("deep", 540, 660, { kind: "DEEP_WORK" }),
    block("lunch", 720, 780),
  ];

  it("places tasks in order at the earliest time that fits, in gaps or focus blocks", () => {
    const out = fillDay(day, [
      { id: "a", title: "A", minutes: 100 },
      { id: "b", title: "B", minutes: 30 },
      { id: "c", title: "C", minutes: null },
      { id: "d", title: "D", minutes: 90 },
    ]);
    expect(out.changes.map((c) => [c.taskId, c.startMin, c.endMin, c.containerId, c.kind])).toEqual(
      [
        ["a", 420, 520, null, "FLEX"],
        ["b", 540, 570, "deep", "DEEP_WORK"],
        ["c", 520, 525, null, "FLEX"],
        ["d", 570, 660, "deep", "DEEP_WORK"],
      ],
    );
    expect(out.unplaced).toEqual([]);
  });

  it("rounds estimates up to 5 minutes and defaults to 5", () => {
    expect(taskMinutes(null)).toBe(5);
    expect(taskMinutes(0)).toBe(5);
    expect(taskMinutes(7)).toBe(10);
    expect(taskMinutes(45)).toBe(45);
  });

  it("lists tasks that don't fit and never places before now", () => {
    const out = fillDay(
      day,
      [
        { id: "big", title: "Big", minutes: 200 },
        { id: "s", title: "S", minutes: 20 },
      ],
      {
        fromMin: 600,
      },
    );
    expect(out.unplaced).toEqual(["big"]);
    expect(out.changes[0]).toMatchObject({
      taskId: "s",
      startMin: 600,
      endMin: 620,
      containerId: "deep",
    });
  });

  it("produces placements that don't overlap anything", () => {
    const out = fillDay(day, [
      { id: "a", title: "A", minutes: 60 },
      { id: "b", title: "B", minutes: 60 },
      { id: "c", title: "C", minutes: 60 },
    ]);
    const placed = out.changes.map((c) =>
      block(c.changeId, c.startMin, c.endMin, { kind: c.kind, taskId: c.taskId }),
    );
    expect(findOverlaps([...day, ...placed]).size).toBe(0);
  });

  it("skips done and task-linked focus blocks", () => {
    const out = fillDay(
      [
        block("done", 540, 600, { kind: "DEEP_WORK", done: true }),
        block("linked", 600, 660, { kind: "DEEP_WORK", taskId: "z" }),
      ],
      [{ id: "a", title: "A", minutes: 30 }],
    );
    expect(out.changes).toEqual([]);
    expect(out.unplaced).toEqual(["a"]);
  });
});

describe("fill: where a task belongs", () => {
  // Wake at 8, work 12–8 PM, exercise 5–6 PM inside it, side project 10–11:30 PM.
  const routine = [
    block("ritual", 480, 525, { kind: "RITUAL", movable: false }),
    block("work", 720, 1020, { kind: "DEEP_WORK" }),
    block("gym", 1020, 1080, { kind: "EXERCISE" }),
    block("work2", 1080, 1200, { kind: "DEEP_WORK" }),
    block("side", 1320, 1410, { kind: "DEEP_WORK" }),
  ];
  const placedAt = (out: ReturnType<typeof fillDay>) =>
    out.changes.map((c) => [c.taskId, c.startMin, c.containerId, c.kind, c.reason]);

  it("puts a workout in the exercise block, where it doesn't count as an overlap", () => {
    const out = fillDay(routine, [{ id: "w", title: "Workout", minutes: 45 }]);
    expect(placedAt(out)).toEqual([["w", 1020, "gym", "EXERCISE", "In your exercise time"]]);
    expect(placementFits(out.changes[0]!, routine)).toBe(true);
  });

  it("keeps a morning task in the morning, outside focus blocks", () => {
    const out = fillDay(routine, [{ id: "w", title: "Morning workout", minutes: 30 }]);
    expect(placedAt(out)).toEqual([["w", 525, null, "EXERCISE", "Morning, as the task says"]]);
  });

  it("leaves a task unplaced when its part of the day has no room", () => {
    const out = fillDay(routine, [{ id: "w", title: "Morning walk", minutes: 30 }], {
      fromMin: 700,
    });
    expect(out.unplaced).toEqual(["w"]);
  });

  it("stays inside waking hours", () => {
    const out = fillDay(routine, [{ id: "late", title: "Read notes", minutes: 60 }], {
      fromMin: 1200,
      awake: { startMin: 480, endMin: 1290 },
    });
    // 8–9:30 PM is free, but quiet hours start at 9:30 PM, so the hour won't fit after 8:30 PM.
    expect(placedAt(out)).toEqual([["late", 1200, null, "FLEX", "Fits in a free gap"]]);
    expect(
      fillDay(routine, [{ id: "late", title: "Read notes", minutes: 60 }], {
        fromMin: 1240,
        awake: { startMin: 480, endMin: 1290 },
      }).unplaced,
    ).toEqual(["late"]);
  });

  it("keeps personal tasks out of work time; others may still use it", () => {
    const day = [routine[0]!, block("work", 720, 1200, { kind: "DEEP_WORK" }), routine[4]!];
    const out = fillDay(
      day,
      [
        { id: "call", title: "Call parents", minutes: 20, pillarKey: "RELATIONSHIPS" },
        { id: "deck", title: "Client deck", minutes: 30, pillarKey: "CAREER" },
      ],
      { fromMin: 720 },
    );
    expect(placedAt(out)).toEqual([
      ["call", 1200, null, "FLEX", "Free time outside work hours"],
      ["deck", 720, "work", "DEEP_WORK", "Fits in your focus time"],
    ]);
  });
});

describe("applying a placement later", () => {
  const change: PlacementChange = {
    changeId: "c1",
    taskId: "t",
    title: "T",
    startMin: 540,
    endMin: 570,
    kind: "DEEP_WORK",
    containerId: "deep",
    reason: "",
  };

  it("still fits inside its focus block, but not once something else takes the time", () => {
    const deep = block("deep", 540, 660, { kind: "DEEP_WORK" });
    expect(placementFits(change, [deep])).toBe(true);
    expect(placementFits(change, [deep, block("call", 550, 580, { kind: "MEETING" })])).toBe(false);
    expect(placementFits(change, [block("lunch", 540, 600)])).toBe(false);
    expect(placementFits({ ...change, startMin: 1430, endMin: 1445 }, [])).toBe(false);
  });
});
