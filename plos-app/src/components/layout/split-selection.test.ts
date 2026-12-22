import { describe, expect, it } from "vitest";
import { appPath } from "./leave-guard";
import { repeatsPress } from "./use-move-guard";
import { depthOf, depthState, neighbour, nextDepth, rowTarget, withItem } from "./split-selection";

describe("the item in the URL", () => {
  it("is added, changed and removed without touching the rest", () => {
    expect(withItem("", "t1")).toBe("?item=t1");
    expect(withItem("?view=ALL&item=t1", "t2")).toBe("?view=ALL&item=t2");
    expect(withItem("?view=ALL&item=t1", null)).toBe("?view=ALL");
    expect(withItem("?item=t1", null)).toBe("");
  });
});

describe("closing goes back to the list", () => {
  it("counts the items opened since the list", () => {
    const first = nextDepth(null, "");
    expect(first).toBe(1);
    expect(nextDepth(depthState(first), "?item=t1")).toBe(2);
  });

  it("has nothing to go back to after a link straight to an item", () => {
    expect(nextDepth(null, "?item=t1")).toBe(0);
    expect(depthOf({ plosItemDepth: "2" })).toBe(0);
    expect(depthOf(undefined)).toBe(0);
  });
});

describe("rows", () => {
  it("the next row takes over, or the previous one at the end", () => {
    expect(neighbour(["a", "b", "c"], "b")).toBe("c");
    expect(neighbour(["a", "b", "c"], "c")).toBe("b");
    expect(neighbour(["a"], "a")).toBeNull();
    expect(neighbour(["a"], "gone")).toBeNull();
  });

  it("arrow keys stop at the ends, and other keys do nothing", () => {
    expect(rowTarget("ArrowDown", 0, 3)).toBe(1);
    expect(rowTarget("ArrowDown", 2, 3)).toBe(2);
    expect(rowTarget("ArrowUp", 0, 3)).toBe(0);
    expect(rowTarget("End", 0, 3)).toBe(2);
    expect(rowTarget("Home", 2, 3)).toBe(0);
    expect(rowTarget("a", 1, 3)).toBeNull();
    expect(rowTarget("ArrowDown", -1, 3)).toBeNull();
  });
});

describe("links that leave unsaved text", () => {
  const here = new URL("https://plos.test/tasks?item=t1") as unknown as Location;
  const link = (href: string, extra: { target?: string; download?: boolean } = {}) =>
    ({
      href,
      target: extra.target ?? "",
      hasAttribute: (name: string) => name === "download" && extra.download === true,
    }) as unknown as HTMLAnchorElement;

  it("are the ones that open another page here", () => {
    expect(appPath(link("https://plos.test/tasks?view=ALL"), here)).toBe("/tasks?view=ALL");
    expect(appPath(link("https://plos.test/approvals#approval-a"), here)).toBe(
      "/approvals#approval-a",
    );
  });

  it("aren't a jump on this page, a new tab, a download or another site", () => {
    expect(appPath(link("https://plos.test/tasks?item=t1#main"), here)).toBeNull();
    expect(appPath(link("https://plos.test/goals", { target: "_blank" }), here)).toBeNull();
    expect(appPath(link("https://plos.test/export", { download: true }), here)).toBeNull();
    expect(appPath(link("https://example.com/"), here)).toBeNull();
  });
});

describe("a double click on a decision", () => {
  const first = { at: 1000, x: 300, y: 200 };
  const again = { at: 1180, x: 302, y: 201 };

  it("doesn't reach the item that took the place of the first", () => {
    expect(repeatsPress(again, first, 1010)).toBe(true);
  });

  it("leaves later clicks, clicks elsewhere and clicks with no move alone", () => {
    expect(repeatsPress({ ...again, at: 1600 }, first, 1010)).toBe(false);
    expect(repeatsPress({ ...again, x: 380 }, first, 1010)).toBe(false);
    expect(repeatsPress(again, first, null)).toBe(false);
    expect(repeatsPress(again, first, 900)).toBe(false);
    expect(repeatsPress(first, null, 990)).toBe(false);
  });
});
