import { describe, expect, it } from "vitest";
import { HOME_PATH, safeRedirectPath } from "./redirect";

describe("safeRedirectPath (ARCHITECTURE §7.5 #20)", () => {
  it("keeps same-site paths with query and hash", () => {
    expect(safeRedirectPath("/tasks")).toBe("/tasks");
    expect(safeRedirectPath("/projects/abc?tab=notes#top")).toBe("/projects/abc?tab=notes#top");
  });

  it.each([
    undefined,
    null,
    "",
    "https://evil.example/steal",
    "//evil.example",
    "/\\evil.example",
    "\\\\evil.example",
    "javascript:alert(1)",
    "tasks",
    "/login?callbackUrl=/tasks",
    "/api/me",
    "/\u0000evil",
    "/.//evil.example",
    "/..//evil.example",
    "/a/..//evil.example",
    "/%2e//evil.example",
    "/%2e%2e//evil.example",
    "/./\\evil.example",
  ])("falls back to the home page for %j", (candidate) => {
    expect(safeRedirectPath(candidate)).toBe(HOME_PATH);
  });
});
