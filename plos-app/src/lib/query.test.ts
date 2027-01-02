import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  apiFetch,
  createQueryClient,
  idempotencyKeys,
  instantUpdate,
  isRetryable,
  isSessionEnded,
  parseSse,
  refreshAfter,
  retryDelay,
  shouldRetryQuery,
  subscribeSession,
} from "./query";

afterEach(() => vi.unstubAllGlobals());

function stubFetch(status: number, body: unknown, headers: Record<string, string> = {}) {
  const fetchMock = vi.fn(
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- typed for mock.calls
    async (_url: string, _init?: RequestInit) =>
      new Response(body === null ? null : JSON.stringify(body), { status, headers }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("retry policy (API §13.3)", () => {
  it("retries network errors and 5xx twice, never 4xx", () => {
    expect(isRetryable(ApiError.network())).toBe(true);
    expect(isRetryable(new ApiError(503, "AI_UNAVAILABLE", "x"))).toBe(true);
    expect(isRetryable(new ApiError(404, "NOT_FOUND", "x"))).toBe(false);
    expect(isRetryable(new Error("boom"))).toBe(false);
    expect(shouldRetryQuery(1, ApiError.network())).toBe(true);
    expect(shouldRetryQuery(2, ApiError.network())).toBe(false);
    expect([retryDelay(0), retryDelay(1)]).toEqual([500, 2000]);
  });

  it("never retries mutations", () => {
    expect(createQueryClient().getDefaultOptions().mutations?.retry).toBe(false);
  });
});

describe("idempotencyKeys", () => {
  const numbered = () => {
    let n = 0;
    return idempotencyKeys(() => `key-${++n}`);
  };

  it("re-uses the key for the same details and gives changed ones their own", () => {
    const keyFor = numbered();
    expect(keyFor({ title: "Walk" })).toBe("key-1");
    expect(keyFor({ title: "Walk" })).toBe("key-1");
    expect(keyFor({ title: "Long walk" })).toBe("key-2");
  });

  it("starts fresh after a success, so the same text can be captured twice", () => {
    const keyFor = numbered();
    expect(keyFor({ content: "Buy milk" })).toBe("key-1");
    keyFor.reset();
    expect(keyFor({ content: "Buy milk" })).toBe("key-2");
    expect(keyFor({ content: "Buy milk" })).toBe("key-2");
  });
});

describe("apiFetch", () => {
  it("unwraps the v2 envelope and sends the idempotency key", async () => {
    const fetchMock = stubFetch(201, { ok: true, data: { id: "t1" } });
    await expect(
      apiFetch("/api/tasks", { method: "POST", body: { title: "x" }, idempotencyKey: "key-1" }),
    ).resolves.toEqual({ id: "t1" });
    const init = fetchMock.mock.calls[0]![1]!;
    expect((init.headers as Record<string, string>)["Idempotency-Key"]).toBe("key-1");
    expect(init.body).toBe('{"title":"x"}');
  });

  it("passes v1 bare JSON through", async () => {
    stubFetch(200, [{ id: 1 }]);
    await expect(apiFetch("/api/tasks")).resolves.toEqual([{ id: 1 }]);
  });

  it("throws ApiError with code, fields and request id", async () => {
    stubFetch(
      422,
      {
        ok: false,
        error: {
          code: "VALIDATION_FAILED",
          message: "Check the fields.",
          fields: { title: "Required" },
        },
      },
      { "x-request-id": "req-9" },
    );
    const error = await apiFetch("/api/tasks").catch((e: unknown) => e);
    expect(error).toMatchObject({
      status: 422,
      code: "VALIDATION_FAILED",
      requestId: "req-9",
      fields: { title: "Required" },
    });
  });

  it("hides v1 server error text behind a safe message", async () => {
    stubFetch(500, { error: "PrismaClientKnownRequestError: amount 1250.50" });
    const error = (await apiFetch("/api/x").catch((e: unknown) => e)) as ApiError;
    expect(error.code).toBe("INTERNAL");
    expect(error.message).not.toContain("1250.50");
  });

  it("maps fetch failures to a network error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))),
    );
    await expect(apiFetch("/api/x")).rejects.toMatchObject({ code: "NETWORK", status: 0 });
  });
});

describe("ended session", () => {
  it("is reported by any request, and cleared by the next one that works", async () => {
    const changes: boolean[] = [];
    const stop = subscribeSession(() => changes.push(isSessionEnded()));

    stubFetch(401, { ok: false, error: { code: "UNAUTHENTICATED", message: "x" } });
    await apiFetch("/api/tasks", { method: "POST", body: {} }).catch(() => {});
    await apiFetch("/api/tasks").catch(() => {});
    stubFetch(500, { error: "x" });
    await apiFetch("/api/tasks").catch(() => {});
    expect(changes).toEqual([true]);

    stubFetch(200, { ok: true, data: [] });
    await apiFetch("/api/tasks");
    expect(changes).toEqual([true, false]);
    stop();
  });

  it("isn't cleared by an older request that succeeds late", async () => {
    let finish: (res: Response) => void = () => {};
    vi.stubGlobal("fetch", () => new Promise<Response>((resolve) => (finish = resolve)));
    const early = apiFetch("/api/board");
    const answerEarly = finish;
    stubFetch(401, { ok: false, error: { code: "UNAUTHENTICATED", message: "x" } });
    await apiFetch("/api/tasks").catch(() => {});
    answerEarly(new Response('{"ok":true,"data":1}'));
    await early;
    expect(isSessionEnded()).toBe(true);

    stubFetch(200, { ok: true, data: [] });
    await apiFetch("/api/tasks");
    expect(isSessionEnded()).toBe(false);
  });
});

describe("refreshAfter", () => {
  it("marks the Board stale after a task change, and leaves unrelated data alone", async () => {
    const client = new QueryClient();
    const stale = (key: string[]) => client.getQueryState(key)?.isInvalidated;
    for (const key of [["board", "2026-12-22"], ["tasks", "list"], ["finance"]]) {
      client.setQueryData(key, 1);
    }
    await refreshAfter(client, "tasks");
    expect(stale(["board", "2026-12-22"])).toBe(true);
    expect(stale(["tasks", "list"])).toBe(true);
    expect(stale(["finance"])).toBe(false);
  });

  it("refreshes a person's promises after a task is changed anywhere", async () => {
    for (const change of ["tasks", "planning", "projects"] as const) {
      const client = new QueryClient();
      client.setQueryData(["people", "detail", "p1"], 1);
      await refreshAfter(client, change);
      expect(client.getQueryState(["people", "detail", "p1"])?.isInvalidated).toBe(true);
    }
  });

  it("covers everything an approved proposal can create", async () => {
    const client = new QueryClient();
    const keys = [
      "goals",
      "habits",
      "planning",
      "tasks",
      "people",
      "key-dates",
      "inbox",
      "notes",
      "links",
    ];
    keys.forEach((key) => client.setQueryData([key], 1));
    await refreshAfter(client, "approvals");
    expect(keys.filter((key) => !client.getQueryState([key])?.isInvalidated)).toEqual([]);
  });
});

describe("createQueryClient", () => {
  it("reports an ended session once a request returns 401", async () => {
    const onUnauthenticated = vi.fn();
    const client = createQueryClient(onUnauthenticated);
    await client
      .fetchQuery({
        queryKey: ["me"],
        queryFn: () => Promise.reject(new ApiError(401, "UNAUTHENTICATED", "x")),
        retry: false,
      })
      .catch(() => {});
    expect(onUnauthenticated).toHaveBeenCalledTimes(1);
  });
});

describe("instantUpdate", () => {
  it("applies the change at once and rolls back on failure", async () => {
    const client = new QueryClient();
    const key = ["tasks", "list"];
    client.setQueryData(key, [{ id: "a", done: false }]);
    const rolledBack = vi.fn();
    const handlers = instantUpdate<Array<{ id: string; done: boolean }>, string>(
      client,
      key,
      (current, id) => current?.map((t) => (t.id === id ? { ...t, done: true } : t)),
      rolledBack,
    );

    const context = await handlers.onMutate("a");
    expect(client.getQueryData(key)).toEqual([{ id: "a", done: true }]);

    handlers.onError(new Error("500"), "a", context);
    expect(client.getQueryData(key)).toEqual([{ id: "a", done: false }]);
    expect(rolledBack).toHaveBeenCalledTimes(1);
  });
});

describe("parseSse", () => {
  it("returns complete events and keeps the unfinished rest", () => {
    const { events, rest } = parseSse(
      'event: token\ndata: {"text":"Hi"}\n\nevent: done\ndata: {"finishReason":"stop"}\n\nevent: tok',
    );
    expect(events).toEqual([
      { event: "token", data: { text: "Hi" } },
      { event: "done", data: { finishReason: "stop" } },
    ]);
    expect(rest).toBe("event: tok");
  });
});
