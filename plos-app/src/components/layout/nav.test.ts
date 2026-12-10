import { describe, expect, it } from "vitest";
import { NAV_GROUPS, isActive, parentFor, titleFor, visibleGroups } from "./nav";

describe("navigation config (DESIGN §7.1)", () => {
  it("keeps the fixed group order", () => {
    expect(NAV_GROUPS.map((g) => g.label)).toEqual([
      null,
      "Pillars",
      "Do",
      "Life",
      "Reflect",
      "AI",
    ]);
  });

  it("never shows destinations whose pages don't exist yet", () => {
    const hrefs = visibleGroups().flatMap((g) => g.items.map((i) => i.href));
    for (const missing of ["/ideas", "/pillars/health"]) {
      expect(hrefs).not.toContain(missing);
    }
    expect(visibleGroups().map((g) => g.label)).not.toContain("Pillars");
    expect(hrefs).not.toContain("/backlog");
  });

  it("matches active items by prefix without false positives", () => {
    const tasks = NAV_GROUPS[2]!.items[0]!;
    expect(isActive(tasks, "/tasks")).toBe(true);
    expect(isActive(tasks, "/tasks/abc")).toBe(true);
    expect(isActive(tasks, "/tasksx")).toBe(false);
  });

  it("derives titles and parents for detail pages", () => {
    expect(titleFor("/board")).toBe("Board");
    expect(titleFor("/reviews")).toBe("Reviews");
    expect(titleFor("/projects/p1")).toBe("Projects");
    expect(titleFor("/profile")).toBe("Settings");
    expect(titleFor("/pillars/health")).toBe("Board");
    expect(parentFor("/projects/p1")?.href).toBe("/projects");
    expect(parentFor("/projects")).toBeNull();
  });
});
