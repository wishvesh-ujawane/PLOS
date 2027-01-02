import { describe, expect, it } from "vitest";
import type { SearchResult } from "@/lib/validations/search";
import { groupResults } from "./group-results";

const result = (type: string, id: string): SearchResult => ({
  type,
  id,
  title: id,
  excerpt: null,
  href: "/",
  pillarKey: null,
  group: `${type}s`,
  mark: null,
});

describe("groupResults", () => {
  it("groups by kind, keeping the server's order of kinds and of results", () => {
    const groups = groupResults([
      result("task", "b"),
      result("task", "a"),
      result("new_kind", "n"),
    ]);
    expect(groups.map((g) => [g.heading, g.results.map((r) => r.id)])).toEqual([
      ["tasks", ["b", "a"]],
      ["new_kinds", ["n"]],
    ]);
  });
});
