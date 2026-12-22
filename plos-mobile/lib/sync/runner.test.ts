import { describe, expect, it, vi } from "vitest";
import { ApiError, type ApiClient } from "~/lib/api/client";
import { keyValue, migrate, outboxStore } from "~/lib/store/database";
import { memoryDb } from "~/tests/memory-db";
import { createSyncEngine } from "./outbox";
import { databasePersister, shouldRetryQuery } from "./query-client";
import { createSyncRunner, LAST_SYNCED_KEY } from "./runner";

const NOW = new Date("2026-12-18T10:00:00.000Z");

async function setup(answer: () => unknown = () => ({})) {
  const db = memoryDb();
  await migrate(db);
  const store = outboxStore(db);
  const meta = keyValue(db, "meta");
  const request = vi.fn(async () => {
    const result = answer();
    if (result instanceof Error) throw result;
    return { data: result, meta: undefined };
  });
  const api = { request } as unknown as ApiClient;
  let n = 0;
  let clock = NOW;
  const now = () => clock;
  const engine = createSyncEngine({
    store,
    api: () => api,
    now,
    uuid: () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`,
  });
  const timers: { run: () => void; ms: number; cancelled: boolean }[] = [];
  const onSignedOut = vi.fn();
  const onUpgradeRequired = vi.fn();
  const runner = createSyncRunner({
    engine,
    store,
    meta,
    now,
    setTimer: (run, ms) => {
      const timer = { run, ms, cancelled: false };
      timers.push(timer);
      return () => {
        timer.cancelled = true;
      };
    },
    onSignedOut,
    onUpgradeRequired,
  });
  const add = (path: string) =>
    engine.enqueue({
      action: "test",
      method: "POST",
      path,
      body: null,
      label: path,
      createsId: null,
    });
  const advance = (ms: number) => {
    clock = new Date(clock.getTime() + ms);
  };
  return { runner, add, advance, request, meta, timers, onSignedOut, onUpgradeRequired };
}

describe("sync runner (ARCHITECTURE §19.5, DESIGN §17.2)", () => {
  it("counts what's waiting while offline and sends it when the phone comes online", async () => {
    const t = await setup();
    await t.runner.start();
    await t.add("/api/tasks/a/complete");
    await t.runner.kick();
    expect(t.request).not.toHaveBeenCalled();
    expect(t.runner.getStatus()).toMatchObject({ online: false, waiting: 1, lastSyncedAt: null });

    t.runner.setOnline(true);
    await vi.waitFor(() => expect(t.runner.getStatus().sending).toBe(false));
    await vi.waitFor(() => expect(t.runner.getStatus().waiting).toBe(0));
    expect(t.request).toHaveBeenCalledTimes(1);
    expect(t.runner.getStatus().lastSyncedAt).toBe(NOW.toISOString());
    expect(await t.meta.get(LAST_SYNCED_KEY)).toBe(NOW.toISOString());
  });

  it("tries again when the backoff ends, and replaces an earlier timer", async () => {
    let fail = true;
    const t = await setup(() => (fail ? new ApiError("NETWORK", "Offline.", 0) : {}));
    await t.runner.start();
    await t.add("/api/tasks/a/complete");
    t.runner.setOnline(true);
    await vi.waitFor(() => expect(t.timers).toHaveLength(1));
    await vi.waitFor(() => expect(t.runner.getStatus().sending).toBe(false));
    await t.runner.kick();
    // Every timer waits for the 30 s backoff; only the newest is still live.
    expect(t.timers.map((x) => x.ms)).toEqual([30_000, 30_000]);
    expect(t.timers.map((x) => x.cancelled)).toEqual([true, false]);
    expect(t.runner.getStatus().waiting).toBe(1);

    fail = false;
    t.advance(30_000);
    t.timers[1]?.run();
    await vi.waitFor(() => expect(t.runner.getStatus().waiting).toBe(0));
  });

  it("reports an ended session and a too-old app, and lists issues for the Sync issues screen", async () => {
    const ended = await setup(() => new ApiError("UNAUTHENTICATED", "Sign in.", 401));
    await ended.runner.start();
    ended.runner.setOnline(true);
    await ended.add("/api/tasks/a/complete");
    await ended.runner.kick();
    expect(ended.onSignedOut).toHaveBeenCalled();

    const old = await setup(() => new ApiError("UPGRADE_REQUIRED", "Update.", 426));
    await old.runner.start();
    old.runner.setOnline(true);
    await old.add("/api/tasks/a/complete");
    await old.runner.kick();
    expect(old.onUpgradeRequired).toHaveBeenCalled();

    const refused = await setup(() => new ApiError("VALIDATION_FAILED", "Check it.", 422));
    await refused.runner.start();
    refused.runner.setOnline(true);
    await refused.add("/api/tasks/a/complete");
    await refused.runner.kick();
    expect(refused.runner.getStatus()).toMatchObject({ waiting: 1, issues: 1 });
    expect(await refused.runner.issues()).toEqual([
      {
        id: expect.any(Number),
        label: "/api/tasks/a/complete",
        issue: { kind: "invalid", message: "Check it." },
      },
    ]);
  });

  it("does nothing once stopped", async () => {
    const t = await setup();
    await t.runner.start();
    t.runner.stop();
    t.runner.setOnline(true);
    await t.add("/api/tasks/a/complete");
    await t.runner.kick();
    expect(t.request).not.toHaveBeenCalled();
  });
});

describe("saved query cache", () => {
  it("retries a GET twice, only when a retry may help (API §13.3)", () => {
    const offline = new ApiError("NETWORK", "Offline.", 0);
    expect([0, 1, 2].map((n) => shouldRetryQuery(n, offline))).toEqual([true, true, false]);
    expect(shouldRetryQuery(0, new ApiError("NOT_FOUND", "Gone.", 404))).toBe(false);
    expect(shouldRetryQuery(0, new Error("bug"))).toBe(false);
  });

  it("saves and restores the cache, and starts empty when it can't read it", async () => {
    const db = memoryDb();
    await migrate(db);
    const kv = keyValue(db, "query_cache");
    const persister = databasePersister(async () => kv);
    expect(await persister.restoreClient()).toBeUndefined();

    const saved = { timestamp: 1, buster: "7", clientState: { queries: [], mutations: [] } };
    await persister.persistClient(saved);
    expect(await persister.restoreClient()).toEqual(saved);

    await kv.set("client", "{not json");
    expect(await persister.restoreClient()).toBeUndefined();
    await persister.removeClient();
    expect(await kv.get("client")).toBeNull();
  });
});
