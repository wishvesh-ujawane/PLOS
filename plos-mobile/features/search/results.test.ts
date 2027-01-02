import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { createApiClient } from "~/lib/api/client";
import {
  cleanQuery,
  groupByKind,
  matchingLabels,
  searchOptions,
  searchView,
  type Found,
} from "./results";

const found = (type: string, id: string, group = type): Found => ({
  type,
  id,
  title: `Made-up ${id}`,
  excerpt: null,
  href: `/x/${id}`,
  pillarKey: null,
  group,
  mark: null,
});

function clientAnswering(fetch: typeof globalThis.fetch) {
  return createApiClient({
    baseUrl: "https://plos.example",
    versionCode: 1,
    getToken: async () => "made-up",
    fetch,
  });
}

const envelope = (data: unknown, meta?: Record<string, unknown>) =>
  new Response(JSON.stringify({ ok: true, data, ...(meta ? { meta } : {}) }));

describe("searchOptions", () => {
  it("asks for the words, takes any kind and notes a partial answer", async () => {
    let url = "";
    const api = clientAnswering(async (input) => {
      url = String(input);
      return envelope([found("a_new_kind", "1")], { partial: true });
    });
    const client = new QueryClient();
    const answer = await client.fetchQuery(searchOptions(api, "road trip"));
    expect(url).toBe("https://plos.example/api/search?q=road+trip");
    expect(answer).toEqual({ results: [found("a_new_kind", "1")], partial: true });
  });

  it("cancels the older request when a newer one starts, and keeps nothing after", async () => {
    const signals: AbortSignal[] = [];
    const api = clientAnswering((_input, init) => {
      signals.push(init?.signal as AbortSignal);
      return new Promise<Response>(() => undefined);
    });
    const client = new QueryClient();
    const observer = new QueryObserver(client, searchOptions(api, "pas"));
    const leave = observer.subscribe(() => undefined);
    await expect.poll(() => signals.length).toBe(1);
    observer.setOptions(searchOptions(api, "passport"));
    await expect.poll(() => signals.length).toBe(2);
    expect(signals[0]?.aborted).toBe(true);
    expect(signals[1]?.aborted).toBe(false);

    leave();
    expect(signals[1]?.aborted).toBe(true);
    await expect.poll(() => client.getQueryCache().getAll().length).toBe(0);
  });
});

describe("searchView", () => {
  const answer = { results: [found("task", "1")], partial: false };
  const base = { typed: "bank", asked: "bank", online: true, answer, failed: false };

  it("needs a connection, whatever is typed", () => {
    expect(searchView({ ...base, online: false }).status).toBe("offline");
    expect(searchView({ ...base, typed: "", online: false }).status).toBe("offline");
  });

  it("starts at two characters", () => {
    expect(searchView({ ...base, typed: "b" }).status).toBe("idle");
  });

  it("never shows the answer to something else than what is typed", () => {
    expect(searchView({ ...base, typed: "bank loan" }).status).toBe("searching");
  });

  it("shows the answer, the failure or the wait", () => {
    expect(searchView(base)).toMatchObject({ status: "done", count: 1, partial: false });
    expect(searchView({ ...base, answer: undefined, failed: true }).status).toBe("failed");
    expect(searchView({ ...base, answer: undefined }).status).toBe("searching");
  });
});

describe("groupByKind", () => {
  it("keeps the server's order and headings, also for unknown kinds", () => {
    const groups = groupByKind([
      found("task", "1", "Tasks"),
      found("task", "2", "Tasks"),
      found("key_date", "3", "Key dates"),
      found("gadget", "4", "Gadgets"),
    ]);
    expect(groups.map((g) => [g.label, g.items.map((i) => i.id)])).toEqual([
      ["Tasks", ["1", "2"]],
      ["Key dates", ["3"]],
      ["Gadgets", ["4"]],
    ]);
  });
});

describe("typed text", () => {
  it("is trimmed and cut at the server's limit", () => {
    expect(cleanQuery("  bank  ")).toBe("bank");
    expect(cleanQuery("a".repeat(150))).toHaveLength(100);
  });

  it("narrows Go to and Create from two letters on", () => {
    const pages = [{ label: "Tasks" }, { label: "Goals" }];
    expect(matchingLabels(pages, "t")).toEqual(pages);
    expect(matchingLabels(pages, "TAS")).toEqual([{ label: "Tasks" }]);
    expect(matchingLabels(pages, "passport")).toEqual([]);
  });
});
