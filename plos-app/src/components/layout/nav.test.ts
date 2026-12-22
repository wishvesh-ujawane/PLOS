import { describe, expect, it } from "vitest";
import { NAV_GROUPS, allDestinations, isActive, parentFor, titleFor, withPillarNames } from "./nav";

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

  it("lists the 8 pillars in their display-group order", () => {
    expect(NAV_GROUPS[1]!.items.map((i) => i.href)).toEqual([
      "/pillars/finance",
      "/pillars/career",
      "/pillars/business",
      "/pillars/health",
      "/pillars/relationships",
      "/pillars/home",
      "/pillars/learning",
      "/pillars/mind",
    ]);
  });

  it("gives every destination its own accessible name", () => {
    const names = allDestinations().map((i) => i.fullLabel ?? i.label);
    expect(new Set(names).size).toBe(names.length);
  });

  it("uses the owner's pillar names", () => {
    const groups = withPillarNames({ HEALTH: "Body" });
    const health = groups[1]!.items.find((i) => i.pillar === "HEALTH")!;
    expect([health.label, health.fullLabel]).toEqual(["Body", "Body pillar"]);
    expect(titleFor("/pillars/health", groups)).toBe("Body");
  });

  it("leaves out pages that aren't in the design", () => {
    const hrefs = allDestinations().map((i) => i.href);
    expect(hrefs).not.toContain("/ideas");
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
    expect(titleFor("/pillars/health")).toBe("Health");
    expect(parentFor("/projects/p1")?.href).toBe("/projects");
    expect(parentFor("/projects")).toBeNull();
  });
});
