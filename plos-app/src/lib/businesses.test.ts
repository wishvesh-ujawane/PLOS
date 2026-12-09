import { describe, expect, it } from "vitest";
import { nextStage, slugify } from "./businesses";

describe("business rules (PRD §7.10)", () => {
  it("suggests a slug from the name that matches the #biz tag format", () => {
    expect(slugify("Interview Prep SaaS")).toBe("interview-prep-saas");
    expect(slugify("  Trailhead — Simplified! ")).toBe("trailhead-simplified");
  });

  it("moves through the stages in order", () => {
    expect(nextStage("IDEA")).toBe("VALIDATE");
    expect(nextStage("FIRST_REVENUE")).toBe("GROW");
    expect(nextStage("SCALE")).toBeNull();
  });
});
