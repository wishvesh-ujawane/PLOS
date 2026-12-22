import { describe, expect, it } from "vitest";
import { GROUPED_PILLAR_KEYS, PILLAR_GROUPS, pillarGroupLabel } from "./pillar-groups";
import { PILLAR_KEYS } from "./pillars";

describe("pillar display groups (DESIGN §7.1)", () => {
  it("shows every stored pillar exactly once, in 6 groups", () => {
    expect(PILLAR_GROUPS).toHaveLength(6);
    expect([...GROUPED_PILLAR_KEYS].sort()).toEqual([...PILLAR_KEYS].sort());
  });

  it("puts paired pillars next to each other under one label", () => {
    expect(pillarGroupLabel("CAREER")).toBe(pillarGroupLabel("BUSINESS"));
    expect(pillarGroupLabel("HOME")).toBe("Family & Relationships");
    expect(GROUPED_PILLAR_KEYS.indexOf("BUSINESS")).toBe(GROUPED_PILLAR_KEYS.indexOf("CAREER") + 1);
  });
});
