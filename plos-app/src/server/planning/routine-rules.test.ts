import { describe, expect, it } from "vitest";
import {
  acceptRoutineChanges,
  clockToMinutes,
  routineChangeProblem,
  type ProposedRoutineChange,
  type RoutineBlockLite,
} from "./routine-rules";

const block = (
  id: string,
  start: number,
  end: number,
  kind: RoutineBlockLite["kind"],
  fixed = false,
): RoutineBlockLite => ({
  id,
  title: id,
  startMin: start * 60,
  endMin: end * 60,
  kind,
  locked: fixed,
  movable: !fixed,
});

// A Saturday: brunch 10–11, learning 11–13, family 14–18, dinner 19–20 (fixed).
const saturday = [
  block("Brunch", 10, 11, "MEAL"),
  block("Learning", 11, 13, "LEARNING"),
  block("Family", 14, 18, "PERSONAL"),
  block("Dinner", 19, 20, "MEAL", true),
];

const add = (start: number, end: number, title = "New"): ProposedRoutineChange => ({
  op: "add",
  workMode: "SATURDAY",
  title,
  kind: "PERSONAL",
  startMin: start,
  endMin: end,
});

describe("routineChangeProblem (FR-PLN-11)", () => {
  it("accepts a free slot, and a block inside a focus block", () => {
    expect(routineChangeProblem(saturday, add(18 * 60, 18 * 60 + 30))).toBeNull();
    expect(routineChangeProblem(saturday, add(11 * 60, 11 * 60 + 30))).toBeNull();
  });

  it("refuses a clash, naming the block it hits", () => {
    expect(routineChangeProblem(saturday, add(19 * 60 + 30, 20 * 60))).toBe(
      "It would overlap 'Dinner' (7:00 PM–8:00 PM).",
    );
    // Partly inside a focus block is still a clash.
    expect(routineChangeProblem(saturday, add(12 * 60 + 30, 13 * 60 + 30))).toMatch(/Learning/);
  });

  it("only moves blocks that exist and aren't fixed, and never across midnight", () => {
    const move = (id: string, start: number, end: number) => ({
      op: "move" as const,
      blockId: id,
      startMin: start,
      endMin: end,
    });
    expect(routineChangeProblem(saturday, move("Learning", 11 * 60 + 30, 13 * 60 + 30))).toBeNull();
    expect(routineChangeProblem(saturday, move("Dinner", 20 * 60, 21 * 60))).toBe(
      "'Dinner' is fixed, so PLOS can't move it.",
    );
    expect(routineChangeProblem(saturday, move("gone", 60, 120))).toMatch(/no longer exists/);
    expect(routineChangeProblem(saturday, add(23 * 60, 23 * 60))).toMatch(/end after it starts/);
  });
});

describe("acceptRoutineChanges", () => {
  it("drops a suggestion that clashes with one accepted before it, and keeps to the limit", () => {
    const modes = new Map([["SATURDAY", saturday]]);
    const changes = [
      add(18 * 60, 18 * 60 + 30, "Call parents"),
      add(18 * 60 + 15, 18 * 60 + 45, "Clashes with the call"),
      add(13 * 60, 14 * 60, "Rest"),
      add(8 * 60, 9 * 60, "Over the limit"),
    ];
    expect(acceptRoutineChanges(modes, changes, 2).map((c) => c.title)).toEqual([
      "Call parents",
      "Rest",
    ]);
  });
});

describe("clockToMinutes", () => {
  it("reads HH:MM, including the end of the day", () => {
    expect(clockToMinutes("07:30")).toBe(450);
    expect(clockToMinutes("24:00")).toBe(1440);
    expect(clockToMinutes("7:30")).toBeNull();
    expect(clockToMinutes("25:00")).toBeNull();
  });
});
