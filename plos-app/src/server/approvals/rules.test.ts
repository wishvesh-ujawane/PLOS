import { describe, expect, it } from "vitest";
import { afterCursor, approvalCursor, memoryReason } from "./rules";

const item = (id: string, day: number) => ({
  id,
  expiresAt: new Date(Date.UTC(2026, 11, day)).toISOString(),
});

describe("approvals cursor", () => {
  const list = [item("a", 10), item("b", 10), item("c", 11), item("d", 12)];

  it("continues after the last item, also once that item was decided", () => {
    const cursor = approvalCursor(list[1]!);
    expect(afterCursor(list, cursor).map((a) => a.id)).toEqual(["c", "d"]);
    const decided = list.filter((a) => a.id !== "b");
    expect(afterCursor(decided, cursor).map((a) => a.id)).toEqual(["c", "d"]);
  });

  it("still reads an id-only cursor, and ends the list when its item is gone", () => {
    expect(afterCursor(list, "c").map((a) => a.id)).toEqual(["d"]);
    expect(afterCursor(list, "gone")).toEqual([]);
    expect(afterCursor(list, "not_a-date")).toEqual([]);
  });
});

describe("memoryReason", () => {
  const source = (type: "CHAT_MESSAGE" | "REVIEW") => ({ type, id: null, link: null });

  it("shows what a replacement replaces, whatever its sensitivity", () => {
    expect(
      memoryReason({
        replaces: { id: "m1", content: "Is open to relocating" },
        sensitivity: "SENSITIVE",
        source: source("CHAT_MESSAGE"),
      }),
    ).toBe('Replaces: "Is open to relocating"');
  });

  it("doesn't call a review lesson an imported file", () => {
    expect(
      memoryReason({ replaces: null, sensitivity: "NORMAL", source: source("REVIEW") }),
    ).toContain("weekly review");
  });
});
