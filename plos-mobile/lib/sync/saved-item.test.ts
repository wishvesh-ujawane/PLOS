import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { showItem, withItem } from "./saved-item";

const V1 = "2026-12-22T10:00:00.000Z";
const V2 = "2026-12-22T11:00:00.000Z";
const row = { id: "t1", title: "Old", updatedAt: V1, project: { id: "p1", title: "Kitchen" } };

describe("the server's answer in the saved answers", () => {
  it("replaces older copies wherever they are, keeping each answer's own fields", () => {
    const pages = { pages: [{ items: [row, { ...row, id: "t2" }] }] };
    const next = withItem(pages, { id: "t1", title: "New", extra: 1, updatedAt: V2 });
    expect(next.pages[0]?.items).toEqual([
      { ...row, title: "New", updatedAt: V2 },
      { ...row, id: "t2" },
    ]);
  });

  it("leaves newer copies, other things with that id, and unrelated answers alone", () => {
    const item = { id: "t1", title: "New", type: "COURSE", updatedAt: V1 };
    const data = [{ ...row, updatedAt: V2 }, { source: { id: "t1", type: "REVIEW" } }];
    expect(withItem(data, item)).toBe(data);
  });

  it("doesn't make an old answer look freshly read", async () => {
    const client = new QueryClient();
    client.setQueryData(["tasks"], [row], { updatedAt: 1000 });
    await showItem(client, { id: "t1", title: "New", updatedAt: V2 });
    expect(client.getQueryData(["tasks"])).toMatchObject([{ title: "New" }]);
    expect(client.getQueryState(["tasks"])?.dataUpdatedAt).toBe(1000);
    client.clear();
  });
});
