import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POST as projectsPost } from "@/app/api/projects/route";
import { DELETE as taskDelete } from "@/app/api/tasks/[id]/route";
import { POST as tasksPost } from "@/app/api/tasks/route";
import { POST as tokensPost } from "@/app/api/tokens/route";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import {
  claimIdempotent,
  IDEMPOTENCY_CLAIM_MS,
  IDEMPOTENCY_TTL_MS,
  releaseIdempotent,
  storeIdempotent,
} from "@/server/auth/idempotency";
import { consumeRateLimit, rateLimitKey, releaseRateLimit } from "@/server/auth/rate-limit";
import { createSession } from "@/server/auth/session";

/** IMPLEMENTATION-PLAN 2.6: fixed-window limits and repeat-safe creates. */
const USER_ID = "it-platform-user";

beforeAll(async () => {
  await prisma.user.upsert({
    where: { id: USER_ID },
    update: {},
    create: { id: USER_ID, email: "platform@example.test", passwordHash: "not-a-real-hash" },
  });
});

beforeEach(async () => {
  await prisma.rateLimit.deleteMany();
  await prisma.idempotencyKey.deleteMany({ where: { userId: USER_ID } });
});

afterAll(async () => {
  await prisma.user.delete({ where: { id: USER_ID } });
  await prisma.$disconnect();
});

async function rejection(promise: Promise<unknown>): Promise<AppError> {
  const error = await promise.then(
    () => null,
    (err: unknown) => err,
  );
  expect(error).toBeInstanceOf(AppError);
  return error as AppError;
}

describe("rate limits", () => {
  const rule = { key: "it:limit", limit: 3, windowSeconds: 60 };

  it("allows the limit, then returns RATE_LIMITED with Retry-After", async () => {
    const start = new Date("2026-12-06T10:00:00Z");
    for (let i = 0; i < 3; i++) await consumeRateLimit(rule, start);
    const error = await rejection(consumeRateLimit(rule, new Date("2026-12-06T10:00:20Z")));
    expect(error.code).toBe("RATE_LIMITED");
    expect(error.status).toBe(429);
    expect(error.retryAfterSeconds).toBe(40);
  });

  it("starts a new window once the old one has passed", async () => {
    const start = new Date("2026-12-06T10:00:00Z");
    for (let i = 0; i < 3; i++) await consumeRateLimit(rule, start);
    await expect(consumeRateLimit(rule, new Date("2026-12-06T10:01:00Z"))).resolves.toBeUndefined();
    const row = await prisma.rateLimit.findUniqueOrThrow({ where: { key: rule.key } });
    expect(row.count).toBe(1);
  });

  it("counts concurrent hits atomically", async () => {
    const now = new Date();
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () => consumeRateLimit({ ...rule, limit: 5 }, now)),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(5);
  });

  it("releases a counted hit without going below zero", async () => {
    const now = new Date();
    await consumeRateLimit(rule, now);
    await releaseRateLimit(rule);
    await releaseRateLimit(rule);
    const row = await prisma.rateLimit.findUniqueOrThrow({ where: { key: rule.key } });
    expect(row.count).toBe(0);
  });

  it("never stores raw emails in keys", () => {
    const key = rateLimitKey("signin:email", { hash: " Owner@Example.test " }, "1.2.3.4");
    expect(key).not.toContain("example");
    expect(key).toBe(rateLimitKey("signin:email", { hash: "owner@example.test" }, "1.2.3.4"));
  });
});

describe("idempotency keys", () => {
  const body = { title: "Plan week" };
  const response = { ok: true, data: { id: "t1" } };

  it("replays the stored response for the same key and body", async () => {
    expect(await claimIdempotent(USER_ID, "k1", body)).toBeNull();
    await storeIdempotent(USER_ID, "k1", 201, response);
    expect(await claimIdempotent(USER_ID, "k1", body)).toEqual({ status: 201, body: response });
  });

  it("lets only one of two copies sent at once run (D-25)", async () => {
    const claims = await Promise.allSettled([
      claimIdempotent(USER_ID, "k-twice", body),
      claimIdempotent(USER_ID, "k-twice", body),
    ]);
    expect(claims.filter((c) => c.status === "fulfilled")).toHaveLength(1);
    const refused = claims.find((c) => c.status === "rejected");
    expect((refused as PromiseRejectedResult).reason).toMatchObject({ code: "RATE_LIMITED" });
  });

  it("runs again after a failed change or a crashed request", async () => {
    await claimIdempotent(USER_ID, "k-fail", body);
    await releaseIdempotent(USER_ID, "k-fail");
    expect(await claimIdempotent(USER_ID, "k-fail", body)).toBeNull();
    const later = new Date(Date.now() + IDEMPOTENCY_CLAIM_MS + 1000);
    expect(await claimIdempotent(USER_ID, "k-fail", body, later)).toBeNull();
  });

  it("returns CONFLICT for the same key with a different body", async () => {
    await claimIdempotent(USER_ID, "k2", body);
    await storeIdempotent(USER_ID, "k2", 201, response);
    const error = await rejection(claimIdempotent(USER_ID, "k2", { title: "Other" }));
    expect(error.code).toBe("CONFLICT");
    expect(error.status).toBe(409);
  });

  it("replays for 7 days, then ignores and replaces the key", async () => {
    const day = 24 * 60 * 60 * 1000;
    await claimIdempotent(USER_ID, "k3", body, new Date(Date.now() - 6 * day));
    await storeIdempotent(USER_ID, "k3", 201, response);
    expect(await claimIdempotent(USER_ID, "k3", body)).not.toBeNull();
    await prisma.idempotencyKey.update({
      where: { userId_key: { userId: USER_ID, key: "k3" } },
      data: { createdAt: new Date(Date.now() - IDEMPOTENCY_TTL_MS - 1000) },
    });
    expect(await claimIdempotent(USER_ID, "k3", { title: "New" })).toBeNull();
  });
  it("rejects keys longer than 100 characters", async () => {
    const error = await rejection(claimIdempotent(USER_ID, "x".repeat(101), body));
    expect(error.code).toBe("VALIDATION_FAILED");
  });

  it("is deleted with the user", async () => {
    await claimIdempotent(USER_ID, "k4", body);
    const fk = await prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM pg_constraint WHERE conname = 'idempotency_keys_user_id_fkey' AND confdeltype = 'c'`;
    expect(Number(fk[0]?.n)).toBe(1);
  });

  it("scopes a key to its route: a retry replays, another endpoint gets CONFLICT", async () => {
    const token = (await createSession(USER_ID, "vitest")).token;
    const post = (handler: typeof tasksPost, path: string) =>
      handler(
        new NextRequest(`http://localhost:3000${path}`, {
          method: "POST",
          headers: {
            origin: "http://localhost:3000",
            cookie: `plos_session=${token}`,
            "content-type": "application/json",
            "idempotency-key": "same-key",
          },
          body: JSON.stringify(body),
        }),
      );

    const first = await post(tasksPost, "/api/tasks");
    const retry = await post(tasksPost, "/api/tasks");
    expect(first.status).toBe(201);
    expect(retry.status).toBe(201);
    expect(await retry.json()).toEqual(await first.json());
    expect(await prisma.task.count({ where: { userId: USER_ID } })).toBe(1);

    const elsewhere = await post(projectsPost, "/api/projects");
    expect(elsewhere.status).toBe(409);
    expect(await prisma.project.count({ where: { userId: USER_ID } })).toBe(0);
  });

  it("makes a delete repeat-safe too, and never stores a response that holds a secret", async () => {
    const token = (await createSession(USER_ID, "vitest")).token;
    const headers = (key?: string) => ({
      origin: "http://localhost:3000",
      cookie: `plos_session=${token}`,
      "content-type": "application/json",
      ...(key ? { "idempotency-key": key } : {}),
    });
    const created = await tasksPost(
      new NextRequest("http://localhost:3000/api/tasks", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ title: "Clear the desk" }),
      }),
    );
    const id = ((await created.json()) as { data: { id: string } }).data.id;
    const remove = (key?: string) =>
      taskDelete(
        new NextRequest(`http://localhost:3000/api/tasks/${id}`, {
          method: "DELETE",
          headers: headers(key),
        }),
        { params: Promise.resolve({ id }) },
      );

    const first = await remove("delete-key");
    expect(first.status).toBe(200);
    // The answer to the first try was lost: the retry gets it again instead of NOT_FOUND.
    const retry = await remove("delete-key");
    expect(retry.status).toBe(200);
    expect(await retry.json()).toEqual(await first.json());
    expect((await remove()).status).toBe(404);

    const newToken = await tokensPost(
      new NextRequest("http://localhost:3000/api/tokens", {
        method: "POST",
        headers: headers("token-key"),
        body: JSON.stringify({
          name: "Planner",
          scopes: ["IMPORT_PLANNER"],
          allowedOrigin: "https://planner.example.test",
        }),
      }),
    );
    expect(newToken.status).toBe(201);
    expect(
      await prisma.idempotencyKey.count({ where: { userId: USER_ID, key: "token-key" } }),
    ).toBe(0);
  });
});
