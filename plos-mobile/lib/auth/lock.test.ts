import { describe, expect, it } from "vitest";
import { LOCK_AFTER_MS, lockOnReturn } from "./lock";

describe("app lock timing (FR-MOB-10)", () => {
  const LEFT = Date.parse("2026-12-18T10:00:00.000Z");

  it("locks again after 5 minutes in the background, not before", () => {
    expect(lockOnReturn(LEFT, LEFT + LOCK_AFTER_MS - 1)).toBe(false);
    expect(lockOnReturn(LEFT, LEFT + LOCK_AFTER_MS)).toBe(true);
  });

  it("doesn't lock when the app never left the screen", () => {
    expect(lockOnReturn(null, LEFT)).toBe(false);
  });
});
