import { describe, expect, it } from "vitest";
import {
  assignLanes,
  durationLabel,
  fromTimeInput,
  nowAndNext,
  rangeLabel,
  toTimeInput,
} from "./timeline";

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
