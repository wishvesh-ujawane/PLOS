import { describe, expect, it } from "vitest";
import { todayWidget, WIDGET_PALETTE, WIDGET_SIZES } from "./content";
import { showsTitles } from "./privacy";

const block = (title: string, startMin: number, endMin: number, done = false) => ({
  title,
  startMin,
  endMin,
  done,
  containerId: null,
});
// 10:00 AM IST on 18 Dec 2026.
const AT = new Date("2026-12-18T04:30:00.000Z");

describe("the home-screen widget (FR-MOB-12, DESIGN §17.8)", () => {
  it("shows the One Thing, block times that stay true, and when it was updated", () => {
    const blocks = [
      block("Deep work", 540, 660),
      block("Lunch", 780, 840),
      block("Walk", 480, 510, true),
    ];
    const shown = todayWidget({ oneThing: " Ship the made-up report ", blocks }, 600, AT);
    expect(shown).toMatchObject({
      eyebrow: "ONE THING",
      title: "Ship the made-up report",
      now: "9:00 AM–11:00 AM · Deep work",
      next: "Then 1:00 PM · Lunch",
      palette: WIDGET_PALETTE,
      sizes: WIDGET_SIZES,
    });
    expect(shown.updated).toMatch(/^Updated .*18 Dec.*10:00 AM$/);
  });

  it("asks to plan the day without a One Thing, and leaves out what isn't there", () => {
    const shown = todayWidget({ oneThing: null, blocks: [block("Lunch", 780, 840)] }, 600, AT);
    expect(shown.title).toBe("Plan your day");
    expect(shown.now).toBe("");
    expect(shown.next).toBe("Then 1:00 PM · Lunch");
  });

  it("shows nothing of the day when titles are hidden", () => {
    const source = { oneThing: "Call the made-up clinic", blocks: [block("Therapy", 540, 660)] };
    const shown = todayWidget(source, 600, AT, { titles: false });
    expect(JSON.stringify(shown)).not.toMatch(/clinic|Therapy/);
    expect(shown.title).toBe("Open PLOS to see your plan");
  });
});

describe("widget titles (owner decision 22 Dec 2026)", () => {
  const meta = (values: Record<string, string>) => ({
    get: async (key: string) => values[key] ?? null,
  });

  it("are hidden while app lock is on, unless the owner chose otherwise", async () => {
    expect(await showsTitles(meta({}))).toBe(true);
    expect(await showsTitles(meta({ appLock: "on" }))).toBe(false);
    expect(await showsTitles(meta({ appLock: "on", widgetTitles: "show" }))).toBe(true);
    expect(await showsTitles(meta({ widgetTitles: "hide" }))).toBe(false);
  });
});
