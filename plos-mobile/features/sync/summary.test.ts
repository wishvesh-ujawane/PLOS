import { describe, expect, it } from "vitest";
import { signOutWarning, syncSummary } from "./summary";

const NOW = new Date("2026-12-18T14:00:00.000Z"); // 7:30 PM IST
const base = { online: true, sending: false, waiting: 0, issues: 0, lastSyncedAt: null };

describe("sync summary (DESIGN §17.2)", () => {
  it("says what's waiting, what needs attention and when it last synced", () => {
    expect(syncSummary(base, NOW)).toBe("Not synced yet");
    expect(syncSummary({ ...base, sending: true, waiting: 3 }, NOW)).toBe("Syncing…");
    expect(
      syncSummary(
        {
          ...base,
          online: false,
          waiting: 3,
          issues: 1,
          lastSyncedAt: "2026-12-18T13:12:00.000Z",
        },
        NOW,
      ),
    ).toBe("You're offline · 2 changes waiting · 1 needs your attention · Last synced 6:42 PM");
    expect(
      syncSummary({ ...base, waiting: 1, lastSyncedAt: "2026-12-17T13:12:00.000Z" }, NOW),
    ).toBe("1 change waiting · Last synced yesterday at 6:42 PM");
  });

  it("warns before signing out only when changes are waiting", () => {
    expect(signOutWarning(0)).toBeNull();
    expect(signOutWarning(1)).toBe("1 change hasn't been sent yet. Signing out will discard it.");
    expect(signOutWarning(3)).toBe(
      "3 changes haven't been sent yet. Signing out will discard them.",
    );
  });
});
