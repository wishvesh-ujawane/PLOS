import { describe, expect, it } from "vitest";
import { pageBanner } from "./banner";

const NOW = new Date("2026-12-18T14:00:00.000Z"); // 7:30 PM IST
const base = { online: true, sending: false, waiting: 0, issues: 0, lastSyncedAt: null };

describe("page banner (DESIGN §17.2)", () => {
  it("shows nothing when online with nothing refused", () => {
    expect(pageBanner({ ...base, waiting: 2 }, NOW)).toBeNull();
  });

  it("says when the saved data is from while offline", () => {
    expect(pageBanner({ ...base, online: false }, NOW)?.message).toBe("You're offline.");
    expect(
      pageBanner({ ...base, online: false, lastSyncedAt: "2026-12-18T13:12:00.000Z" }, NOW)
        ?.message,
    ).toBe("You're offline. Showing what was saved at 6:42 PM.");
    expect(
      pageBanner({ ...base, online: false, lastSyncedAt: "2026-12-17T13:12:00.000Z" }, NOW)
        ?.message,
    ).toBe("You're offline. Showing what was saved yesterday at 6:42 PM.");
  });

  it("puts offline before sync issues", () => {
    expect(pageBanner({ ...base, online: false, issues: 2 }, NOW)?.kind).toBe("offline");
    expect(pageBanner({ ...base, issues: 1 }, NOW)?.message).toBe("1 change needs your attention.");
    expect(pageBanner({ ...base, issues: 3 }, NOW)?.message).toBe("3 changes need your attention.");
  });
});
