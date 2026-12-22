import { describe, expect, it } from "vitest";
import {
  assignLanes,
  dayRail,
  dragMinutes,
  durationLabel,
  fromTimeInput,
  nowAndNext,
  pressMoved,
  rangeLabel,
  toTimeInput,
} from "./timeline";

describe("dragging a block", () => {
  it("snaps to 5 minutes and stays inside the day", () => {
    const block = { startMin: 30, endMin: 90 };
    expect(dragMinutes(16, 1, block)).toBe(15);
    expect(dragMinutes(1, 1, block)).toBe(0);
    expect(dragMinutes(-500, 1, block)).toBe(-30);
    expect(dragMinutes(5000, 1, block)).toBe(1350);
  });

  it("treats a finger that moves while holding as a scroll", () => {
    expect(pressMoved({ x: 100, y: 100 }, { x: 103, y: 104 })).toBe(false);
    expect(pressMoved({ x: 100, y: 100 }, { x: 100, y: 112 })).toBe(true);
  });
});

describe("assignLanes", () => {
  it("gives overlapping blocks their own lanes and others a single lane", () => {
    const out = assignLanes([
      { id: "a", startMin: 540, endMin: 600 },
      { id: "b", startMin: 570, endMin: 630 },
      { id: "c", startMin: 600, endMin: 660 },
      { id: "d", startMin: 700, endMin: 760 },
    ]);
    expect(out.get("a")).toEqual({ lane: 0, lanes: 2 });
    expect(out.get("b")).toEqual({ lane: 1, lanes: 2 });
    expect(out.get("c")).toEqual({ lane: 0, lanes: 2 });
    expect(out.get("d")).toEqual({ lane: 0, lanes: 1 });
  });
});

describe("time helpers", () => {
  it("round-trips time inputs, with midnight as the end of the day", () => {
    expect(toTimeInput(545)).toBe("09:05");
    expect(toTimeInput(1440)).toBe("00:00");
    expect(fromTimeInput("09:05")).toBe(545);
    expect(fromTimeInput("00:00", true)).toBe(1440);
    expect(fromTimeInput("00:00")).toBe(0);
    expect(fromTimeInput("9:5")).toBeNull();
  });

  it("labels ranges and durations", () => {
    expect(rangeLabel(540, 720)).toBe("9:00 AM – 12:00 PM");
    expect(durationLabel(5)).toBe("5 min");
    expect(durationLabel(90)).toBe("1 h 30 min");
    expect(durationLabel(120)).toBe("2 h");
  });
});

describe("nowAndNext", () => {
  const b = (
    id: string,
    s: number,
    e: number,
    over: Partial<{ containerId: string | null; done: boolean }> = {},
  ) => ({
    id,
    startMin: s,
    endMin: e,
    containerId: null,
    done: false,
    ...over,
  });
  it("finds the current block and the next one, ignoring tasks inside blocks and done ones", () => {
    const blocks = [
      b("deep", 540, 720),
      b("task", 540, 570, { containerId: "deep" }),
      b("lunch", 720, 780),
      b("walk", 780, 800, { done: true }),
      b("call", 800, 830),
    ];
    expect(nowAndNext(blocks, 600)).toMatchObject({ now: { id: "deep" }, next: { id: "lunch" } });
    expect(nowAndNext(blocks, 785)).toMatchObject({ now: null, next: { id: "call" } });
    expect(nowAndNext(blocks, 900)).toEqual({ now: null, next: null });
  });
});

describe("dayRail", () => {
  const b = (
    id: string,
    s: number,
    e: number,
    over: Partial<{ containerId: string | null; done: boolean }> = {},
  ) => ({ id, startMin: s, endMin: e, containerId: null, done: false, ...over });
  const blocks = [
    b("lunch", 720, 780),
    b("deep", 540, 720),
    b("task2", 600, 630, { containerId: "deep" }),
    b("task1", 540, 570, { containerId: "deep" }),
    b("call", 800, 830),
  ];

  it("lists top-level blocks in time order with their tasks and marks now and next", () => {
    const rail = dayRail(blocks, 600);
    expect(rail.rows.map((r) => [r.block.id, r.state])).toEqual([
      ["deep", "now"],
      ["lunch", "future"],
      ["call", "future"],
    ]);
    expect(rail.rows[0]!.tasks.map((t) => t.id)).toEqual(["task1", "task2"]);
    expect(rail.nextId).toBe("lunch");
    expect(rail.lineAt).toBeNull();
  });

  it("puts the Now line in the gap between blocks, or after the last one", () => {
    const gap = dayRail(blocks, 790);
    expect(gap.rows.map((r) => r.state)).toEqual(["past", "past", "future"]);
    expect(gap.lineAt).toBe(2);
    expect(gap.nextId).toBe("call");
    expect(dayRail(blocks, 900).lineAt).toBe(3);
    expect(dayRail(blocks, 300).lineAt).toBe(0);
  });

  it("has no Now line or Next block on other days", () => {
    const other = dayRail(blocks, null);
    expect(other.rows.every((r) => r.state === "future")).toBe(true);
    expect(other).toMatchObject({ nextId: null, lineAt: null });
  });
});
