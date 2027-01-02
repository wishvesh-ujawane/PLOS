import { describe, expect, it } from "vitest";
import { earlierVersions } from "./versions";

const chain = (...rows: Array<[string, string | null]>) =>
  new Map(rows.map(([id, supersedesId]) => [id, { id, supersedesId }]));
const ids = (start: string | null, old: ReturnType<typeof chain>) =>
  earlierVersions(start, old).map((v) => v.id);

describe("earlierVersions (FR-AIM-04)", () => {
  it("follows what each version replaced, newest first, whatever the rows' order", () => {
    expect(ids("v2", chain(["v1", null], ["v3", "x"], ["v2", "v1"]))).toEqual(["v2", "v1"]);
  });

  it("is empty for a memory without a past", () => {
    expect(ids(null, chain(["v1", null]))).toEqual([]);
  });

  it("stops at a version that is gone, and never goes round in a circle", () => {
    expect(ids("v2", chain(["v2", "deleted"]))).toEqual(["v2"]);
    expect(ids("a", chain(["a", "b"], ["b", "a"]))).toEqual(["a", "b"]);
  });
});
