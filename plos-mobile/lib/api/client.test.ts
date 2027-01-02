import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { latestReleaseSchema } from "@/lib/validations/app-update";
import { ApiError, createApiClient, isRetryable, type ApiClientConfig } from "./client";

const BASE = "https://plos.example.test";
const task = z.object({ id: z.string(), title: z.string() });

function respond(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers });
}

/** A client whose `fetch` answers with `answer` and records what was sent. */
function clientWith(answer: () => Promise<Response>, overrides: Partial<ApiClientConfig> = {}) {
  const fetchMock = vi.fn<typeof fetch>(answer);
  const client = createApiClient({
    baseUrl: `${BASE}/`,
    versionCode: 7,
    getToken: async () => "plos_ms_session",
    fetch: fetchMock,
    ...overrides,
  });
  const sent = () => {
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    return { url, init, headers: (init?.headers ?? {}) as Record<string, string> };
  };
  return { client, sent };
}

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  const error = await promise.then(
    () => null,
    (err: unknown) => err,
  );
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
}

describe("createApiClient (ARCHITECTURE §19.4)", () => {
  it("sends the session, the app version and the body, and returns the checked data", async () => {
    const { client, sent } = clientWith(async () =>
      respond(201, { ok: true, data: { id: "t1", title: "Plan week" } }),
    );
    const result = await client.request("/api/tasks", {
      method: "POST",
      body: { title: "Plan week" },
      schema: task,
      idempotencyKey: "key-1",
    });

    expect(result).toEqual({ data: { id: "t1", title: "Plan week" }, meta: undefined });
    expect(sent().url).toBe(`${BASE}/api/tasks`);
    expect(sent().init?.method).toBe("POST");
    expect(sent().init?.body).toBe(JSON.stringify({ title: "Plan week" }));
    expect(sent().headers).toEqual({
      accept: "application/json",
      "x-plos-client": "android/7",
      authorization: "Bearer plos_ms_session",
      "content-type": "application/json",
      "idempotency-key": "key-1",
    });
  });

  it("sends no credential when signed out, and passes list meta through", async () => {
    const { client, sent } = clientWith(
      async () => respond(200, { ok: true, data: [], meta: { nextCursor: "c2" } }),
      { getToken: async () => null },
    );
    const result = await client.request("/api/tasks", { schema: z.array(task) });
    expect(result.meta).toEqual({ nextCursor: "c2" });
    expect(sent().headers).toEqual({ accept: "application/json", "x-plos-client": "android/7" });
    expect(sent().init?.method).toBe("GET");
  });

  it("uploads a form as it is, leaving its content type to the platform", async () => {
    const { client, sent } = clientWith(async () =>
      respond(201, { ok: true, data: { id: "t1", title: "x" } }),
    );
    const form = new FormData();
    form.set("file", "a,b\n1,2");
    await client.request("/api/imports/finance-clarity", { method: "POST", form, schema: task });
    expect(sent().init?.body).toBe(form);
    expect(sent().headers["content-type"]).toBeUndefined();
  });

  it("refuses an address that isn't https and a path outside the API", async () => {
    const config = { versionCode: 1, getToken: async () => null, fetch: vi.fn<typeof fetch>() };
    expect(() => createApiClient({ ...config, baseUrl: "http://plos.example.test" })).toThrow();
    const { client } = clientWith(async () => respond(200, { ok: true, data: null }));
    await expect(client.request("/login", { schema: z.null() })).rejects.toThrow(/\/api\//);
  });

  it("turns the server's error envelope into an ApiError with fields and retry time", async () => {
    const { client } = clientWith(async () =>
      respond(
        429,
        {
          ok: false,
          error: { code: "RATE_LIMITED", message: "Try again later.", requestId: "r-1" },
        },
        { "retry-after": "90" },
      ),
    );
    const limited = await failure(client.request("/api/tasks", { schema: z.array(task) }));
    expect(limited).toMatchObject({
      code: "RATE_LIMITED",
      status: 429,
      message: "Try again later.",
      requestId: "r-1",
      retryAfterSeconds: 90,
    });

    const invalid = clientWith(async () =>
      respond(422, {
        ok: false,
        error: {
          code: "VALIDATION_FAILED",
          message: "Check it.",
          fields: { title: "Enter a title." },
        },
      }),
    );
    const error = await failure(invalid.client.request("/api/tasks", { schema: task }));
    expect(error.fields).toEqual({ title: "Enter a title." });
  });

  it("treats an error code newer than this app as INTERNAL, keeping the message", async () => {
    const { client } = clientWith(async () =>
      respond(418, { ok: false, error: { code: "SOMETHING_NEW", message: "A new kind of no." } }),
    );
    const error = await failure(client.request("/api/tasks", { schema: task }));
    expect(error).toMatchObject({ code: "INTERNAL", status: 418, message: "A new kind of no." });
  });

  it("reports an ended session and a too-old app once each, to the right handler", async () => {
    const onSessionEnded = vi.fn();
    const onUpgradeRequired = vi.fn();
    const handlers = { onSessionEnded, onUpgradeRequired };
    const envelope = (code: string) => ({ ok: false, error: { code, message: "No." } });

    const ended = clientWith(async () => respond(401, envelope("UNAUTHENTICATED")), handlers);
    expect((await failure(ended.client.request("/api/me", { schema: z.null() }))).status).toBe(401);
    expect(onSessionEnded).toHaveBeenCalledTimes(1);

    // A wrong password at sign-in is also a 401, but there's no session to end.
    const signIn = clientWith(async () => respond(401, envelope("UNAUTHENTICATED")), {
      ...handlers,
      getToken: async () => null,
    });
    await failure(signIn.client.request("/api/ext/v1/auth/sign-in", { schema: z.null() }));
    expect(onSessionEnded).toHaveBeenCalledTimes(1);

    const old = clientWith(async () => respond(426, envelope("UPGRADE_REQUIRED")), handlers);
    const upgrade = await failure(old.client.request("/api/me", { schema: z.null() }));
    expect(upgrade.code).toBe("UPGRADE_REQUIRED");
    expect(onUpgradeRequired).toHaveBeenCalledTimes(1);
  });

  it("reports no connection as NETWORK, and lets a cancelled request through as cancelled", async () => {
    const offline = clientWith(async () => {
      throw new TypeError("Network request failed");
    });
    const error = await failure(offline.client.request("/api/tasks", { schema: z.array(task) }));
    expect(error).toMatchObject({ code: "NETWORK", status: 0 });

    const controller = new AbortController();
    controller.abort();
    const cancelled = clientWith(async () => {
      throw new DOMException("Aborted", "AbortError");
    });
    await expect(
      cancelled.client.request("/api/tasks", { schema: z.array(task), signal: controller.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });
  });

  it("says PLOS isn't answering when something else answers, and that's worth retrying", async () => {
    const cases = [
      // What Vercel sends for a paused deployment.
      () => respond(402, "Payment required\n\nDEPLOYMENT_DISABLED"),
      () => respond(200, "<html>Wi-Fi login page</html>"),
      () => respond(503, "<html>Service unavailable</html>"),
      () => respond(200, { data: { id: "t1" } }),
    ];
    for (const answer of cases) {
      const { client } = clientWith(async () => answer());
      const error = await failure(client.request("/api/tasks/t1", { schema: task }));
      expect(error.code).toBe("SERVER_UNAVAILABLE");
      expect(error.message).toBe("PLOS isn't answering right now. Try again later.");
      expect(isRetryable(error)).toBe(true);
    }
  });

  it("never returns data it couldn't check", async () => {
    const cases = [
      () => respond(200, { ok: true, data: { id: 1, title: "wrong type" } }),
      () => respond(500, { ok: true, data: { id: "t1", title: "ok on a failed status" } }),
    ];
    for (const answer of cases) {
      const { client } = clientWith(async () => answer());
      const error = await failure(client.request("/api/tasks/t1", { schema: task }));
      expect(error.code).toBe("BAD_RESPONSE");
    }
  });

  it("checks responses with the schemas shared with the server", async () => {
    const { client } = clientWith(async () =>
      respond(200, { ok: true, data: { status: "UNKNOWN", minSupportedVersionCode: 1 } }),
    );
    const { data } = await client.request("/api/ext/v1/app/android/latest", {
      schema: latestReleaseSchema,
    });
    expect(data.status).toBe("UNKNOWN");
  });
});

describe("isRetryable (API §13.3)", () => {
  it("is true for no answer, rate limits and server failures only", () => {
    expect(isRetryable(new ApiError("NETWORK", "x", 0))).toBe(true);
    expect(isRetryable(new ApiError("RATE_LIMITED", "x", 429))).toBe(true);
    expect(isRetryable(new ApiError("INTERNAL", "x", 500))).toBe(true);
    expect(isRetryable(new ApiError("AI_UNAVAILABLE", "x", 503))).toBe(true);
    for (const [code, status] of [
      ["CONFLICT", 409],
      ["NOT_FOUND", 404],
      ["VALIDATION_FAILED", 422],
      ["UNAUTHENTICATED", 401],
      ["UPGRADE_REQUIRED", 426],
    ] as const) {
      expect(isRetryable(new ApiError(code, "x", status))).toBe(false);
    }
    expect(isRetryable(new Error("other"))).toBe(false);
  });
});

describe("uploading to a signed Storage link (API §7.4)", () => {
  const LINK = "https://files.example.test/object/upload/sign/a?token=t";
  const bytes = new Blob(["made up"]);

  it("puts the bytes with their type, and never the session or app headers", async () => {
    const { client, sent } = clientWith(async () => respond(200, {}));
    await client.upload(LINK, bytes, "image/png");
    expect(sent().url).toBe(LINK);
    expect(sent().init).toMatchObject({ method: "PUT", body: bytes, credentials: "omit" });
    expect(sent().headers).toEqual({ "content-type": "image/png" });
  });

  it("reports a refusal or no connection, and ends no session", async () => {
    const onSessionEnded = vi.fn();
    const refused = clientWith(async () => respond(401, "no"), { onSessionEnded });
    const error = await failure(refused.client.upload(LINK, bytes, "image/png"));
    expect(error).toMatchObject({ code: "STORAGE_FAILED", status: 401 });
    expect(onSessionEnded).not.toHaveBeenCalled();

    const offline = clientWith(async () => {
      throw new TypeError("Network request failed");
    });
    const lost = await failure(offline.client.upload(LINK, bytes, "image/png"));
    expect(lost.code).toBe("NETWORK");
    await expect(
      offline.client.upload("http://files.example.test/a", bytes, "image/png"),
    ).rejects.toThrow(/https/);
  });
});

describe("streamed replies (API §7.15)", () => {
  function streamOf(chunks: string[]): ReadableStream<Uint8Array> {
    const encoder = new TextEncoder();
    return new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
        controller.close();
      },
    });
  }

  it("calls back for each event as it arrives, even split across chunks", async () => {
    const body = streamOf([
      'event: message\ndata: {"userMessageId":"u1","assistantMessageId":"a1"}\n\nevent: tok',
      'en\ndata: {"text":"Hel"}\n\nevent: token\ndata: {"text":"lo"}\n\n',
      'event: done\ndata: {"finishReason":"stop"}',
    ]);
    const streamFetch = vi.fn<typeof fetch>(async () => new Response(body, { status: 200 }));
    const { client } = clientWith(async () => respond(500, {}), { streamFetch });
    const events: string[] = [];
    await client.stream("/api/chat/sessions/s1/messages", { body: { content: "Hi" } }, (e) =>
      events.push(`${e.event}:${JSON.stringify(e.data)}`),
    );
    expect(events).toEqual([
      'message:{"userMessageId":"u1","assistantMessageId":"a1"}',
      'token:{"text":"Hel"}',
      'token:{"text":"lo"}',
      'done:{"finishReason":"stop"}',
    ]);
    const [, init] = streamFetch.mock.calls[0] ?? [];
    expect((init?.headers as Record<string, string>).accept).toBe("text/event-stream");
  });

  it("throws the server's error when the reply can't start", async () => {
    const streamFetch = vi.fn<typeof fetch>(async () =>
      respond(429, { ok: false, error: { code: "RATE_LIMITED", message: "Too many messages." } }),
    );
    const { client } = clientWith(async () => respond(500, {}), { streamFetch });
    const error = await failure(
      client.stream("/api/chat/sessions/s1/messages", {}, () => undefined),
    );
    expect([error.code, error.message]).toEqual(["RATE_LIMITED", "Too many messages."]);
  });
});
