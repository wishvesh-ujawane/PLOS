import { describe, expect, it, vi } from "vitest";
import { Drafts } from "./drafts";

describe("Drafts", () => {
  it("keeps each chat's own text and tells the composer", () => {
    const drafts = new Drafts();
    const listener = vi.fn();
    const stop = drafts.subscribe(listener);
    drafts.set("a", "Half a thought");
    expect(drafts.get("a")).toBe("Half a thought");
    expect(drafts.get("b")).toBe("");
    stop();
    drafts.set("a", "");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("a message that couldn't be sent comes back without replacing newer text", () => {
    const drafts = new Drafts();
    drafts.restore("a", "First");
    expect(drafts.get("a")).toBe("First");
    drafts.set("a", "Written since");
    drafts.restore("a", "First");
    expect(drafts.get("a")).toBe("First\n\nWritten since");
  });
});
