import { describe, expect, it } from "vitest";
import { cn } from "./utils";

describe("cn", () => {
  it("keeps a text colour next to a type-scale size, and merges sizes with sizes", () => {
    expect(cn("bg-accent text-on-accent", "text-small")).toBe(
      "bg-accent text-on-accent text-small",
    );
    expect(cn("text-small", "text-body")).toBe("text-body");
    expect(cn("text-ink", "text-accent")).toBe("text-accent");
  });
});
