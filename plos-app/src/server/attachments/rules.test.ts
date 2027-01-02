import { describe, expect, it } from "vitest";
import { isOwnFilePath, limitProblem, oldUploads } from "./rules";

const MB = 1024 * 1024;
const ID = "0b9c1c1e-1f57-4d0a-9a54-3f6a8c1d2e3f";

describe("isOwnFilePath", () => {
  it("takes only a signed upload in the owner's own files folder", () => {
    expect(isOwnFilePath("u1", `u1/files/${ID}`)).toBe(true);
    for (const path of [
      `u2/files/${ID}`,
      `u1/vision/${ID}`,
      `u1/files/${ID}/more`,
      `u1/files/../../u2/files/${ID}`,
      "u1/files/..",
      "u1/files/",
    ]) {
      expect(isOwnFilePath("u1", path)).toBe(false);
    }
  });
});

describe("limitProblem (FR-ATT-02)", () => {
  it("allows the 10th file and exactly 500 MB", () => {
    expect(limitProblem(9, 499 * MB, MB)).toBeNull();
  });

  it("refuses the 11th file and a byte over 500 MB", () => {
    expect(limitProblem(10, 0, 1)).toContain("10 files");
    expect(limitProblem(0, 499 * MB, MB + 1)).toContain("500 MB");
  });
});

describe("oldUploads (the daily clean-up)", () => {
  const now = new Date("2027-01-03T03:00:00Z");
  const ago = (hours: number) => now.getTime() - hours * 60 * 60 * 1000;

  it("picks only dated files older than 24 hours in the files folder", () => {
    const files = [
      { path: "u1/files/old", changedAt: ago(25) },
      { path: "u1/files/day-old", changedAt: ago(24) },
      { path: "u1/files/new", changedAt: ago(1) },
      { path: "u1/files/undated", changedAt: null },
      { path: "u1/vision/old", changedAt: ago(100) },
      { path: "u2/files/old", changedAt: ago(100) },
    ];
    expect(oldUploads("u1", files, now)).toEqual(["u1/files/old"]);
  });
});
