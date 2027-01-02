import { describe, expect, it } from "vitest";
import { dayFromLink } from "./link";

describe("dayFromLink", () => {
  const today = "2026-12-31";

  it("opens the day a search result names", () => {
    expect(dayFromLink("2026-12-01", today)).toBe("2026-12-01");
    expect(dayFromLink(today, today)).toBe(today);
  });

  it("ignores a day that hasn't come, isn't real or isn't there", () => {
    expect(dayFromLink("2027-01-01", today)).toBeNull();
    expect(dayFromLink("2026-02-30", today)).toBeNull();
    expect(dayFromLink("yesterday", today)).toBeNull();
    expect(dayFromLink(undefined, today)).toBeNull();
  });
});
