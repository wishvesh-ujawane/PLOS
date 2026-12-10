import { describe, expect, it } from "vitest";
import { focusDayNumber, focusEndDate, focusEnded, visionDateStage } from "./focus";

describe("90-day focus", () => {
  it("ends on day 90", () => {
    expect(focusEndDate("2026-12-01")).toBe("2027-02-28");
  });

  it("counts day X of 90, clamped", () => {
    expect(focusDayNumber("2026-12-01", "2026-12-01")).toBe(1);
    expect(focusDayNumber("2026-12-01", "2026-12-08")).toBe(8);
    expect(focusDayNumber("2026-12-01", "2027-06-01")).toBe(90);
    expect(focusDayNumber("2026-12-10", "2026-12-08")).toBe(0);
  });

  it("has ended the day after day 90", () => {
    expect(focusEnded("2027-02-28", "2027-02-28")).toBe(false);
    expect(focusEnded("2027-02-28", "2027-03-01")).toBe(true);
  });
});

describe("visionDateStage", () => {
  const today = "2026-12-08";
  it("is soon within 7 days, passed after the date, else nothing", () => {
    expect(visionDateStage("2026-12-08", today)).toBe("soon");
    expect(visionDateStage("2026-12-15", today)).toBe("soon");
    expect(visionDateStage("2026-12-16", today)).toBeNull();
    expect(visionDateStage("2026-12-07", today)).toBe("passed");
    expect(visionDateStage(null, today)).toBeNull();
  });
});
