import { describe, expect, it } from "vitest";
import { todayWidget, WIDGET_PALETTE, WIDGET_SIZES } from "./content";

const block = (title: string, startMin: number, endMin: number, done = false) => ({
  title,
  startMin,
  endMin,
  done,
  containerId: null,
});

describe("the home-screen widget (FR-MOB-12, DESIGN §17.8)", () => {
  it("shows the One Thing, the block now with its end, and the next block", () => {
    const blocks = [
      block("Deep work", 540, 660),
      block("Lunch", 780, 840),
      block("Walk", 480, 510, true),
    ];
    expect(todayWidget({ oneThing: " Ship the made-up report ", blocks }, 600)).toEqual({
      eyebrow: "ONE THING",
      title: "Ship the made-up report",
      now: "Now: Deep work · until 11:00 AM",
      next: "Next: Lunch · 1:00 PM",
      palette: WIDGET_PALETTE,
      sizes: WIDGET_SIZES,
    });
  });

  it("asks to plan the day without a One Thing, and leaves out what isn't there", () => {
    const shown = todayWidget({ oneThing: null, blocks: [block("Lunch", 780, 840)] }, 600);
    expect(shown.title).toBe("Plan your day");
    expect(shown.now).toBe("");
    expect(shown.next).toBe("Next: Lunch · 1:00 PM");
  });
});
