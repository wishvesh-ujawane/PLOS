import { describe, expect, it } from "vitest";
import { keyValue, migrate } from "~/lib/store/database";
import { memoryDb } from "~/tests/memory-db";
import { recentStore, withRecent } from "./recent";

describe("recent searches (FR-SRC-03)", () => {
  it("keeps five, newest first, each once", () => {
    let list: string[] = [];
    for (const words of ["one", "two", "three", "four", "five", "six", " TWO "]) {
      list = withRecent(list, words);
    }
    expect(list).toEqual(["TWO", "six", "five", "four", "three"]);
  });

  it("ignores what is too short to search for", () => {
    expect(withRecent(["bank"], " a ")).toEqual(["bank"]);
  });

  it("is kept in the database until cleared", async () => {
    const db = memoryDb();
    await migrate(db);
    const store = recentStore(keyValue(db, "meta"));
    await store.add("passport");
    await store.add("कौशल");
    expect(await recentStore(keyValue(db, "meta")).read()).toEqual(["कौशल", "passport"]);
    await store.clear();
    expect(await store.read()).toEqual([]);
  });

  it("starts again when what was saved can't be read", async () => {
    const db = memoryDb();
    await migrate(db);
    const meta = keyValue(db, "meta");
    await meta.set("recentSearches", "not a list");
    expect(await recentStore(meta).read()).toEqual([]);
  });
});
