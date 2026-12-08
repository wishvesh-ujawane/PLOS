import { describe, expect, it } from "vitest";
import { focusWarning } from "./projects";

describe("focusWarning", () => {
  it("is null with exactly one project in focus, or nothing active yet", () => {
    expect(focusWarning(1, 3)).toBeNull();
    expect(focusWarning(0, 0)).toBeNull();
  });

  it("explains a missing or crowded focus", () => {
    expect(focusWarning(0, 2)).toContain("No project is in Focus now");
    expect(focusWarning(2, 2)).toContain("2 projects are in Focus now");
  });
});
