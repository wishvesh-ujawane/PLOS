import { describe, expect, it } from "vitest";
import { DAY_MIN, effectiveTimeMin, medicationDue, scheduledDue } from "./notifications";

const h = (hours: number, minutes = 0) => hours * 60 + minutes;
/** The same clock time on the day after the reminder's own day. */
const next = (hours: number, minutes = 0) => DAY_MIN + h(hours, minutes);
const NIGHT = { startMin: h(22, 30), endMin: h(6, 30) };
const LUNCH = { startMin: h(12), endMin: h(14) };

/** Every 15-minute tick (at :00, :15, …) that would send, over the reminder's day and the next. */
const ticks = (due: (minutes: number) => boolean) =>
  Array.from({ length: (2 * DAY_MIN) / 15 }, (_, i) => i * 15).filter(due);

describe("effectiveTimeMin (D-29)", () => {
  it("keeps a time outside quiet hours and moves one inside to their end", () => {
    expect(effectiveTimeMin(h(9), NIGHT)).toBe(h(9));
    expect(effectiveTimeMin(h(6), NIGHT)).toBe(h(6, 30));
    expect(effectiveTimeMin(h(23), NIGHT)).toBe(next(6, 30));
    expect(effectiveTimeMin(h(13), LUNCH)).toBe(h(14));
    expect(effectiveTimeMin(h(23), { startMin: h(8), endMin: h(8) })).toBe(h(23));
  });
});

describe("scheduledDue across midnight (D-29)", () => {
  it("sends a time inside quiet hours the next morning, when they end", () => {
    const sends = ticks((m) => scheduledDue(h(23), m, NIGHT));
    expect(sends[0]).toBe(next(6, 30));
    expect(sends.at(-1)).toBe(next(9, 15));
  });

  it("sends a time near midnight on the first tick after it, on either side", () => {
    const none = { startMin: 0, endMin: 0 };
    expect(ticks((m) => scheduledDue(h(23, 50), m, none))[0]).toBe(next(0));
    expect(ticks((m) => scheduledDue(h(23, 40), m, none))[0]).toBe(h(23, 45));
  });

  it("never loses a time whose next tick is already in quiet hours", () => {
    for (let time = 0; time < DAY_MIN; time += 1) {
      expect(ticks((m) => scheduledDue(time, m, NIGHT)).length, `at ${time}`).toBeGreaterThan(0);
    }
    expect(ticks((m) => scheduledDue(h(22, 20), m, NIGHT))[0]).toBe(next(6, 30));
    // A tick saw it in time, so the morning isn't a second chance.
    expect(scheduledDue(h(22), next(6, 30), NIGHT)).toBe(false);
  });
});

describe("medicationDue across midnight (D-29)", () => {
  it("reminds of a dose just before midnight on the first tick of the next day", () => {
    expect(ticks((m) => medicationDue(h(23, 50), m))).toEqual([
      next(0),
      next(0, 15),
      next(0, 30),
      next(0, 45),
    ]);
  });
});
