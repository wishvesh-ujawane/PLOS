import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { HttpError } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { defineRoute, isAuthorizedCron, toErrorEnvelope, withMeta } from "@/lib/http";
import { claimIdempotent, releaseIdempotent, storeIdempotent } from "@/server/auth/idempotency";
import { consumeRateLimit } from "@/server/auth/rate-limit";
import { resolveSession } from "@/server/auth/session";

vi.mock("@/server/auth/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/auth/session")>()),
  resolveSession: vi.fn(),
}));
vi.mock("@/server/auth/rate-limit", () => ({ consumeRateLimit: vi.fn() }));
vi.mock("@/server/auth/idempotency", () => ({
  claimIdempotent: vi.fn(async () => null),
  releaseIdempotent: vi.fn(async () => undefined),
  storeIdempotent: vi.fn(async () => undefined),
}));

const ORIGIN = "http://localhost:3000";
const session = (renewed = false) => ({
  sessionId: "session-1",
  user: {
    id: "user-1",
    email: "owner@example.test",
    firstName: null,
    lastName: null,
    theme: "SYSTEM" as const,
  },
  expiresAt: new Date("2027-01-05T00:00:00Z"),
  renewed,
});
const signedIn = (renewed = false) => vi.mocked(resolveSession).mockResolvedValue(session(renewed));

function request(method: string, init: { body?: unknown; headers?: Record<string, string> } = {}) {
  return new NextRequest(`${ORIGIN}/api/things?limit=5`, {
    method,
    headers: { origin: ORIGIN, "content-type": "application/json", ...init.headers },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("defineRoute", () => {
  const create = defineRoute(
    {
      auth: "session",
      body: z.object({ title: z.string().min(1) }),
      status: 201,
    },
    async ({ body, userId }) => ({ title: body.title, userId }),
  );

  it("returns the success envelope with request id and no-store", async () => {
    signedIn();
    const res = await create(request("POST", { body: { title: "Plan week" } }));
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true, data: { title: "Plan week", userId: "user-1" } });
    expect(res.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("rejects missing sessions with 401 before reading the body", async () => {
    vi.mocked(resolveSession).mockResolvedValue(null);
    const res = await create(request("POST", { body: { title: "x" } }));
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("UNAUTHENTICATED");
  });

  it("clears an invalid session cookie on 401", async () => {
    vi.mocked(resolveSession).mockResolvedValue(null);
    const res = await create(
      request("POST", { body: { title: "x" }, headers: { cookie: "plos_session=stale" } }),
    );
    expect(res.status).toBe(401);
    expect(res.headers.get("set-cookie")).toMatch(/plos_session=;.*Max-Age=0/i);
  });

  it("re-issues the cookie when the session was renewed", async () => {
    signedIn(true);
    const res = await create(
      request("POST", { body: { title: "x" }, headers: { cookie: "plos_session=tok" } }),
    );
    expect(res.status).toBe(201);
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/plos_session=tok/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    expect(cookie).toMatch(/Path=\//);
    expect(cookie).not.toMatch(/Secure/i);
  });

  it("rejects cross-origin and origin-less state changes with 403", async () => {
    signedIn();
    const foreign = await create(
      request("POST", { body: { title: "x" }, headers: { origin: "https://evil.example" } }),
    );
    expect(foreign.status).toBe(403);
    const noOrigin = new NextRequest(`${ORIGIN}/api/things`, { method: "POST", body: "{}" });
    expect((await create(noOrigin)).status).toBe(403);
  });

  it("maps validation failures to 422 with field messages", async () => {
    signedIn();
    const res = await create(request("POST", { body: { title: "" } }));
    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.error.code).toBe("VALIDATION_FAILED");
    expect(Object.keys(json.error.fields)).toEqual(["title"]);
  });

  it("rejects malformed JSON", async () => {
    signedIn();
    const req = new NextRequest(`${ORIGIN}/api/things`, {
      method: "POST",
      headers: { origin: ORIGIN },
      body: "{not json",
    });
    expect((await create(req)).status).toBe(422);
  });

  it("parses params and query, and wraps meta", async () => {
    signedIn();
    const list = defineRoute(
      {
        auth: "session",
        params: z.object({ id: z.string() }),
        query: z.object({ limit: z.coerce.number().int().max(100) }),
      },
      async ({ params, query }) => withMeta([params.id], { limit: query.limit }),
    );
    const res = await list(request("GET"), { params: Promise.resolve({ id: "abc" }) });
    expect(await res.json()).toEqual({ ok: true, data: ["abc"], meta: { limit: 5 } });
  });

  it("returns 429 with Retry-After when a limit is hit", async () => {
    signedIn();
    vi.mocked(consumeRateLimit).mockRejectedValueOnce(
      new AppError("RATE_LIMITED", undefined, { retryAfterSeconds: 90 }),
    );
    const limited = defineRoute(
      {
        auth: "session",
        rateLimit: ({ userId }) => [{ key: `t:${userId}`, limit: 1, windowSeconds: 60 }],
      },
      async () => "ok",
    );
    const res = await limited(request("GET"));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("90");
    expect(consumeRateLimit).toHaveBeenCalledWith({ key: "t:user-1", limit: 1, windowSeconds: 60 });
  });

  it("replays and stores repeat-safe creates", async () => {
    signedIn();
    vi.mocked(claimIdempotent).mockResolvedValueOnce({ status: 201, body: { ok: true, data: 1 } });
    const headers = { "idempotency-key": "key-1" };
    const replayed = await create(request("POST", { body: { title: "x" }, headers }));
    expect(replayed.status).toBe(201);
    expect(await replayed.json()).toEqual({ ok: true, data: 1 });
    expect(storeIdempotent).not.toHaveBeenCalled();

    await create(request("POST", { body: { title: "y" }, headers }));
    // The key is fingerprinted with its route, so it can't replay another endpoint's response.
    const fingerprint = { route: "POST /api/things", body: { title: "y" } };
    expect(claimIdempotent).toHaveBeenLastCalledWith("user-1", "key-1", fingerprint);
    expect(storeIdempotent).toHaveBeenCalledWith("user-1", "key-1", 201, {
      ok: true,
      data: { title: "y", userId: "user-1" },
    });
  });

  it("honours the key on every kind of change to a session route (API §3.6)", async () => {
    signedIn();
    const headers = { "idempotency-key": "key-2" };
    const update = defineRoute(
      { auth: "session", body: z.object({ title: z.string() }) },
      async () => "updated",
    );
    const remove = defineRoute({ auth: "session" }, async () => null);

    await update(request("PATCH", { body: { title: "x" }, headers }));
    expect(storeIdempotent).toHaveBeenLastCalledWith("user-1", "key-2", 200, {
      ok: true,
      data: "updated",
    });

    await remove(request("DELETE", { headers }));
    expect(storeIdempotent).toHaveBeenLastCalledWith("user-1", "key-2", 200, {
      ok: true,
      data: null,
    });
  });

  it("ignores the key on reads, uploads, opted-out and non-session routes, and never stores a streamed reply", async () => {
    signedIn();
    const headers = { "idempotency-key": "key-3" };
    const read = defineRoute({ auth: "session" }, async () => "read");
    const secret = defineRoute({ auth: "session", idempotent: false }, async () => "new-secret");
    const open = defineRoute({ auth: "public" }, async () => "ok");
    const stream = defineRoute({ auth: "session" }, async () => new NextResponse("event: done"));

    await read(request("GET", { headers }));
    await secret(request("POST", { headers }));
    await open(request("POST", { headers }));
    await read(
      request("POST", {
        headers: { ...headers, "content-type": "multipart/form-data; boundary=x" },
      }),
    );
    expect(claimIdempotent).not.toHaveBeenCalled();

    await stream(request("POST", { headers }));
    expect(storeIdempotent).not.toHaveBeenCalled();
    expect(releaseIdempotent).toHaveBeenCalledWith("user-1", "key-3");
  });

  it("gives the key back when the change fails, and never reports a saved change as failed", async () => {
    signedIn();
    const headers = { "idempotency-key": "key-4" };
    const fails = defineRoute({ auth: "session" }, async () => {
      throw new AppError("NOT_FOUND");
    });
    expect((await fails(request("POST", { headers }))).status).toBe(404);
    expect(releaseIdempotent).toHaveBeenCalledWith("user-1", "key-4");

    vi.mocked(releaseIdempotent).mockClear();
    vi.mocked(storeIdempotent).mockRejectedValueOnce(new Error("database away"));
    const saves = defineRoute({ auth: "session" }, async () => "saved");
    expect((await saves(request("POST", { headers }))).status).toBe(200);
    expect(releaseIdempotent).not.toHaveBeenCalled();
  });

  it("hides unexpected errors behind INTERNAL and logs only the error name", async () => {
    signedIn();
    const boom = defineRoute({ auth: "session" }, async () => {
      throw new Error("amount 1250.50 for Groceries");
    });
    const res = await boom(request("GET"));
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(text).not.toContain("1250.50");
    const logged = vi.mocked(console.error).mock.calls.flat().join(" ");
    expect(logged).not.toContain("1250.50");
    expect(logged).toContain("unhandled_error");
  });

  it("authenticates cron routes with the bearer secret only", async () => {
    const job = defineRoute({ auth: "cron" }, async () => "ran");
    const denied = new NextRequest(`${ORIGIN}/api/cron/x`, { method: "POST" });
    expect((await job(denied)).status).toBe(401);
    const allowed = new NextRequest(`${ORIGIN}/api/cron/x`, {
      method: "POST",
      headers: { authorization: "Bearer unit-test-cron-secret" },
    });
    expect((await job(allowed)).status).toBe(200);
  });
});

describe("Android app sessions (ARCHITECTURE §7.2, API §8.4)", () => {
  const APP = { authorization: "Bearer plos_ms_app-token", "x-plos-client": "android/1" };
  const STALE_COOKIE = {
    name: "plos_session",
    value: "must-not-be-set",
    httpOnly: true as const,
    secure: false,
    sameSite: "lax" as const,
    path: "/" as const,
    expires: new Date(0),
  };

  /** A request as the app sends it: no Origin header, no cookie jar. */
  function appRequest(method: string, headers: Record<string, string> = APP) {
    return new NextRequest(`${ORIGIN}/api/things`, {
      method,
      headers: { "content-type": "application/json", ...headers },
      body: method === "GET" ? undefined : "{}",
    });
  }

  const change = defineRoute({ auth: "session" }, async ({ userId, setCookie }) => {
    setCookie(STALE_COOKIE);
    return { userId };
  });
  const appOnly = defineRoute({ auth: "mobile" }, async ({ userId }) => ({ userId }));

  it("accepts a bearer session without an Origin and never sets a cookie", async () => {
    signedIn(true);
    const res = await change(appRequest("POST"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, data: { userId: "user-1" } });
    expect(resolveSession).toHaveBeenCalledWith("plos_ms_app-token", {
      renew: true,
      kind: "MOBILE",
    });
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("looks the cookie up as a web session, and still needs the Origin", async () => {
    signedIn();
    const cookie = { cookie: "plos_session=tok" };
    expect((await change(request("POST", { headers: cookie }))).status).toBe(200);
    expect(resolveSession).toHaveBeenCalledWith("tok", { renew: true, kind: "WEB" });
    expect((await change(appRequest("POST", cookie))).status).toBe(403);
  });

  it("refuses a bearer and a cookie together without looking either up", async () => {
    signedIn();
    const res = await change(appRequest("POST", { ...APP, cookie: "plos_session=tok" }));
    expect(res.status).toBe(401);
    expect(resolveSession).not.toHaveBeenCalled();
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("rejects an unknown bearer session", async () => {
    vi.mocked(resolveSession).mockResolvedValue(null);
    expect((await change(appRequest("GET"))).status).toBe(401);
  });

  it("answers UPGRADE_REQUIRED for a missing or malformed client version, before the lookup", async () => {
    signedIn();
    const { authorization } = APP;
    const versions: Record<string, string>[] = [
      {},
      { "x-plos-client": "android/0" },
      { "x-plos-client": "ios/3" },
    ];
    for (const version of versions) {
      const res = await change(appRequest("GET", { authorization, ...version }));
      expect(res.status).toBe(426);
      expect((await res.json()).error.code).toBe("UPGRADE_REQUIRED");
    }
    expect(resolveSession).not.toHaveBeenCalled();
  });

  it("app-only routes take the bearer session only and aren't version-gated", async () => {
    signedIn();
    expect((await appOnly(request("POST"))).status).toBe(401);
    expect(
      (await appOnly(request("POST", { headers: { cookie: "plos_session=tok" } }))).status,
    ).toBe(401);
    expect(resolveSession).not.toHaveBeenCalled();

    const res = await appOnly(appRequest("POST", { authorization: APP.authorization }));
    expect(res.status).toBe(200);
    expect(resolveSession).toHaveBeenCalledWith("plos_ms_app-token", {
      renew: true,
      kind: "MOBILE",
    });
  });

  it("the app's public sign-in skips the origin check and can't set a cookie", async () => {
    const signIn = defineRoute({ auth: "mobile-public" }, async ({ setCookie }) => {
      setCookie(STALE_COOKIE);
      return { token: "returned-once" };
    });
    const res = await signIn(appRequest("POST", {}));
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toBeNull();

    const webPublic = defineRoute({ auth: "public" }, async () => "ok");
    expect((await webPublic(appRequest("POST", {}))).status).toBe(403);
  });
});

describe("isAuthorizedCron", () => {
  const req = (authorization?: string) =>
    new Request(`${ORIGIN}/api/cron/x`, { headers: authorization ? { authorization } : {} });

  it("accepts only the exact bearer secret", () => {
    expect(isAuthorizedCron(req("Bearer s3cret"), "s3cret")).toBe(true);
    expect(isAuthorizedCron(req("Bearer s3cre"), "s3cret")).toBe(false);
    expect(isAuthorizedCron(req("s3cret"), "s3cret")).toBe(false);
    expect(isAuthorizedCron(req(), "s3cret")).toBe(false);
  });

  it("fails closed when no secret is configured", () => {
    expect(() => isAuthorizedCron(req("Bearer x"), undefined)).toThrow(AppError);
  });
});

describe("toErrorEnvelope", () => {
  it("maps v1 HttpError statuses and hides unknown ones", () => {
    expect(toErrorEnvelope(new HttpError(404, "Task not found"), "r").body.error).toEqual({
      code: "NOT_FOUND",
      message: "Task not found",
      requestId: "r",
    });
    const hidden = toErrorEnvelope(new HttpError(418, "secret detail"), "r");
    expect(hidden.status).toBe(500);
    expect(hidden.body.error.message).not.toContain("secret");
  });
});
