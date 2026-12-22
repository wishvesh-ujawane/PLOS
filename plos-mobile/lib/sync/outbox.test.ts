import { describe, expect, it, vi } from "vitest";
import { ApiError, type ApiClient } from "~/lib/api/client";
import { keyValue, migrate, outboxStore } from "~/lib/store/database";
import { memoryDb } from "~/tests/memory-db";
import {
  createSyncEngine,
  MAX_SERVER_FAILURES,
  retryDelayMs,
  type QueuedChange,
  type SyncEngineDeps,
} from "./outbox";
import { changeFor, queueAction } from "./registry";
import { isTempId, tempIdsIn, withRealIds } from "./temp-ids";

const START = new Date("2026-12-18T10:00:00.000Z");
const later = (ms: number) => new Date(START.getTime() + ms);

interface Sent {
  path: string;
  method: string | undefined;
  body: unknown;
  key: string | undefined;
}

/** A queue on a real (in-memory) SQLite store, with a fake API and a fixed clock. */
async function setup(answer: (sent: Sent) => unknown = () => ({})) {
  const db = memoryDb();
  await migrate(db);
  const store = outboxStore(db);
  const sent: Sent[] = [];
  const api = {
    request: vi.fn(
      async (
        path: string,
        options: { method?: string; body?: unknown; idempotencyKey?: string },
      ) => {
        const call = {
          path,
          method: options.method,
          body: options.body,
          key: options.idempotencyKey,
        };
        sent.push(call);
        const result = await answer(call);
        if (result instanceof Error) throw result;
        return { data: result, meta: undefined };
      },
    ),
  } as unknown as ApiClient;
  let clock = START;
  let counter = 0;
  const dropped: { change: QueuedChange; reason: string }[] = [];
  const deps: SyncEngineDeps = {
    store,
    api: () => api,
    now: () => clock,
    uuid: () => `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`,
    onDropped: (change, reason) => dropped.push({ change, reason }),
  };
  const engine = createSyncEngine(deps);
  return {
    db,
    store,
    engine,
    deps,
    sent,
    dropped,
    setClock: (next: Date) => {
      clock = next;
    },
    queued: async () => (await store.list()).map((c) => c.path),
  };
}

const complete = queueAction<{ id: string; title: string }>("test.complete", {
  build: ({ id, title }) => ({
    method: "POST",
    path: `/api/tasks/${id}/complete`,
    label: `Task: ${title}`,
  }),
});
const createTask = queueAction<{ title: string }>("test.create", {
  creates: true,
  build: ({ title }) => ({
    method: "POST",
    path: "/api/tasks",
    body: { title },
    label: `Task: ${title}`,
  }),
});
const addSubtask = queueAction<{ taskId: string; title: string }>("test.subtask", {
  build: ({ taskId, title }) => ({
    method: "POST",
    path: `/api/tasks/${taskId}/subtasks`,
    body: { title, parent: taskId },
    label: `Subtask: ${title}`,
  }),
});

async function queue<I>(
  t: Awaited<ReturnType<typeof setup>>,
  action: Parameters<typeof changeFor<I>>[0],
  input: I,
) {
  const { change, createdId } = changeFor(action, input, t.deps.uuid);
  await t.engine.enqueue(change);
  return createdId;
}

const offline = () => new ApiError("NETWORK", "You're offline or PLOS can't be reached.", 0);

describe("sending waiting changes (ARCHITECTURE §19.5)", () => {
  it("sends in the order they were made, each with its own key, then forgets them", async () => {
    const t = await setup();
    await queue(t, complete, { id: "task-a", title: "A" });
    await queue(t, complete, { id: "task-b", title: "B" });

    expect(await t.engine.flush()).toEqual({ status: "done" });
    expect(t.sent.map((s) => s.path)).toEqual([
      "/api/tasks/task-a/complete",
      "/api/tasks/task-b/complete",
    ]);
    expect(new Set(t.sent.map((s) => s.key)).size).toBe(2);
    expect(t.sent.every((s) => s.method === "POST")).toBe(true);
    expect(await t.queued()).toEqual([]);
  });

  it("rewrites a temporary id to the real one once the create is sent", async () => {
    const t = await setup((sent) => (sent.path === "/api/tasks" ? { id: "cserver123" } : {}));
    const tempId = await queue(t, createTask, { title: "Renew passport" });
    expect(isTempId(tempId)).toBe(true);
    await queue(t, addSubtask, { taskId: tempId as string, title: "Book slot" });
    await queue(t, complete, { id: tempId as string, title: "Renew passport" });

    await t.engine.flush();
    expect(t.sent.map((s) => s.path)).toEqual([
      "/api/tasks",
      "/api/tasks/cserver123/subtasks",
      "/api/tasks/cserver123/complete",
    ]);
    expect(t.sent[1]?.body).toEqual({ title: "Book slot", parent: "cserver123" });
    expect(await t.store.idMap()).toEqual(new Map([[tempId, "cserver123"]]));
  });

  it("lists what's still waiting by real ids once the server has created the item", async () => {
    const t = await setup((sent) =>
      sent.path === "/api/tasks" ? { id: "cserver123" } : offline(),
    );
    const tempId = await queue(t, createTask, { title: "Renew passport" });
    await queue(t, complete, { id: tempId as string, title: "Renew passport" });
    expect((await t.engine.waiting()).map((c) => c.path)).toEqual([
      "/api/tasks",
      `/api/tasks/${tempId}/complete`,
    ]);

    await t.engine.flush();
    const waiting = await t.engine.waiting();
    expect(waiting.map((c) => c.path)).toEqual(["/api/tasks/cserver123/complete"]);
    // The stored change keeps its temporary id; only the listing is rewritten.
    expect(await t.queued()).toEqual([`/api/tasks/${tempId}/complete`]);
  });

  it("holds the queue at a change that may succeed later, then re-sends it with the same key", async () => {
    let online = false;
    const t = await setup(() => (online ? {} : offline()));
    await queue(t, complete, { id: "task-a", title: "A" });
    await queue(t, complete, { id: "task-b", title: "B" });

    expect(await t.engine.flush()).toEqual({
      status: "waiting",
      retryAt: later(30_000).toISOString(),
    });
    expect(t.sent).toHaveLength(1);
    const firstKey = t.sent[0]?.key;

    // Too early: nothing is sent, the queue still waits.
    t.setClock(later(10_000));
    expect((await t.engine.flush()).status).toBe("waiting");
    expect(t.sent).toHaveLength(1);

    online = true;
    t.setClock(later(30_000));
    expect(await t.engine.flush()).toEqual({ status: "done" });
    expect(t.sent.map((s) => s.path)).toEqual([
      "/api/tasks/task-a/complete",
      "/api/tasks/task-a/complete",
      "/api/tasks/task-b/complete",
    ]);
    expect(t.sent[1]?.key).toBe(firstKey);
  });

  it("waits longer after each failure, and at least as long as the server asks", async () => {
    expect([1, 2, 3, 4, 5, 6, 20].map((n) => retryDelayMs(n))).toEqual([
      30_000, 60_000, 120_000, 240_000, 480_000, 900_000, 900_000,
    ]);
    expect(retryDelayMs(1, 120)).toBe(120_000);

    const t = await setup(
      () => new ApiError("RATE_LIMITED", "Too many.", 429, { retryAfterSeconds: 300 }),
    );
    await queue(t, complete, { id: "task-a", title: "A" });
    expect(await t.engine.flush()).toEqual({
      status: "waiting",
      retryAt: later(300_000).toISOString(),
    });
    expect((await t.store.list())[0]?.attempts).toBe(1);
  });

  it("runs one send at a time when asked twice", async () => {
    const t = await setup();
    await queue(t, complete, { id: "task-a", title: "A" });
    const [first, second] = await Promise.all([t.engine.flush(), t.engine.flush()]);
    expect(first).toEqual(second);
    expect(t.sent).toHaveLength(1);
  });
});

describe("changes the server refuses (PRD FR-MOB-05)", () => {
  it("drops a change to an item deleted elsewhere, and the changes that depend on it", async () => {
    const t = await setup((sent) =>
      sent.path === "/api/tasks" ? new ApiError("NOT_FOUND", "Gone.", 404) : {},
    );
    const tempId = await queue(t, createTask, { title: "Under a deleted project" });
    await queue(t, complete, { id: tempId as string, title: "Under a deleted project" });
    await queue(t, complete, { id: "task-b", title: "B" });

    expect(await t.engine.flush()).toEqual({ status: "done" });
    expect(t.sent.map((s) => s.path)).toEqual(["/api/tasks", "/api/tasks/task-b/complete"]);
    expect(t.dropped.map((d) => [d.change.label, d.reason])).toEqual([
      ["Task: Under a deleted project", "deleted"],
      ["Task: Under a deleted project", "deleted"],
    ]);
    expect(await t.queued()).toEqual([]);
  });

  it("sets an invalid change aside with its field errors and carries on, holding its dependents", async () => {
    const t = await setup((sent) =>
      sent.path === "/api/tasks"
        ? new ApiError("VALIDATION_FAILED", "Some details need attention.", 422, {
            fields: { title: "Use at most 200 characters." },
          })
        : {},
    );
    const tempId = await queue(t, createTask, { title: "x".repeat(300) });
    await queue(t, complete, { id: tempId as string, title: "Too long" });
    await queue(t, complete, { id: "task-b", title: "B" });

    expect(await t.engine.flush()).toEqual({ status: "done" });
    expect(t.sent.map((s) => s.path)).toEqual(["/api/tasks", "/api/tasks/task-b/complete"]);
    const [issue, held] = await t.store.list();
    expect(issue?.issue).toEqual({
      kind: "invalid",
      message: "Some details need attention.",
      fields: { title: "Use at most 200 characters." },
    });
    expect(held?.issue).toBeNull();
    expect(t.dropped).toEqual([]);
  });

  it("after a 409, drops a change the server already has and keeps a real conflict", async () => {
    const t = await setup(() => new ApiError("CONFLICT", "This changed elsewhere. Reload.", 409));
    const applied = vi.fn(async (change: QueuedChange) => change.label === "Task: already there");
    t.deps.alreadyApplied = applied;
    const engine = createSyncEngine(t.deps);
    for (const title of ["already there", "edited on the web"]) {
      const { change } = changeFor(complete, { id: `id-${title.length}`, title }, t.deps.uuid);
      await engine.enqueue(change);
    }

    await engine.flush();
    const left = await t.store.list();
    expect(left.map((c) => c.label)).toEqual(["Task: edited on the web"]);
    expect(left[0]?.issue?.kind).toBe("conflict");
    expect(applied).toHaveBeenCalledTimes(2);
  });

  it("stops without losing anything when the session ended or the app is too old", async () => {
    const ended = await setup(() => new ApiError("UNAUTHENTICATED", "Sign in again.", 401));
    await queue(ended, complete, { id: "task-a", title: "A" });
    expect(await ended.engine.flush()).toEqual({ status: "signedOut" });
    expect(await ended.queued()).toHaveLength(1);

    const old = await setup(() => new ApiError("UPGRADE_REQUIRED", "Update PLOS.", 426));
    await queue(old, complete, { id: "task-a", title: "A" });
    expect(await old.engine.flush()).toEqual({ status: "upgradeRequired" });
    expect((await old.store.list())[0]?.issue).toBeNull();
  });

  it("sends an issue again with a corrected body and a new key, or discards it", async () => {
    let refuse = true;
    const t = await setup(() =>
      refuse ? new ApiError("VALIDATION_FAILED", "Check the title.", 422) : { id: "creal" },
    );
    const tempId = await queue(t, createTask, { title: "" });
    await queue(t, complete, { id: tempId as string, title: "Fixed" });
    await t.engine.flush();
    const [issue] = await t.store.list();
    const oldKey = t.sent[0]?.key;

    refuse = false;
    await t.engine.retryIssue(issue?.id as number, { title: "Fixed" });
    await t.engine.flush();
    expect(t.sent.slice(1).map((s) => [s.path, s.body])).toEqual([
      ["/api/tasks", { title: "Fixed" }],
      ["/api/tasks/creal/complete", undefined],
    ]);
    expect(t.sent[1]?.key).not.toBe(oldKey);
    expect(await t.queued()).toEqual([]);

    refuse = true;
    await queue(t, complete, { id: "task-z", title: "Z" });
    await t.engine.flush();
    const [again] = await t.store.list();
    await t.engine.discard(again?.id as number);
    expect(await t.queued()).toEqual([]);
  });

  it("sets a change PLOS keeps failing on aside, so the ones after it are sent (D-26)", async () => {
    const t = await setup((sent) =>
      sent.path.includes("bad") ? new ApiError("INTERNAL", "Something went wrong.", 500) : {},
    );
    await t.engine.enqueue(changeFor(complete, { id: "bad", title: "A" }, t.deps.uuid).change);
    await t.engine.enqueue(changeFor(complete, { id: "good", title: "B" }, t.deps.uuid).change);
    for (let hour = 1; hour <= MAX_SERVER_FAILURES; hour++) {
      t.setClock(later(hour * 60 * 60_000));
      await t.engine.flush();
    }
    expect((await t.store.list()).map((c) => [c.path, c.issue?.kind])).toEqual([
      ["/api/tasks/bad/complete", "stuck"],
    ]);
  });

  it("never sets a change aside for being offline or the server being down", async () => {
    const t = await setup(() => new ApiError("SERVER_UNAVAILABLE", "Not answering.", 502));
    await t.engine.enqueue(changeFor(complete, { id: "a", title: "A" }, t.deps.uuid).change);
    for (let hour = 1; hour <= MAX_SERVER_FAILURES + 2; hour++) {
      t.setClock(later(hour * 60 * 60_000));
      await t.engine.flush();
    }
    expect((await t.store.list())[0]?.issue).toBeNull();
  });

  it("lets a failure that isn't the API's through, and keeps the change", async () => {
    const t = await setup(() => new TypeError("a bug"));
    await queue(t, complete, { id: "task-a", title: "A" });
    await expect(t.engine.flush()).rejects.toThrow("a bug");
    expect(await t.queued()).toHaveLength(1);
  });
});

describe("autosaved documents (API §3.5)", () => {
  const saveEntry = queueAction<{ date: string; did: string; expectedUpdatedAt?: string }>(
    "test.entry",
    {
      document: true,
      build: ({ date, ...body }) => ({
        method: "PUT",
        path: `/api/daily-entries/${date}`,
        body,
        label: `Daily check-in for ${date}`,
      }),
    },
  );
  const conflict = () => new ApiError("CONFLICT", "This changed elsewhere. Reload", 409);

  async function documentSetup(answer: (sent: Sent) => unknown) {
    const t = await setup(answer);
    const versions = new Map<string, string>();
    const engine = createSyncEngine({
      ...t.deps,
      documents: {
        isDocument: ({ action }) => action === "test.entry",
        versions: {
          get: async (path) => versions.get(path) ?? null,
          set: async (path, version) => void versions.set(path, version),
        },
      },
    });
    return { ...t, engine, versions };
  }

  it("merges a partial save into the unsent one, so earlier fields aren't lost", async () => {
    const t = await documentSetup(() => ({ updatedAt: "2026-12-18T10:00:05.000Z" }));
    await queue(t, saveEntry, { date: "2026-12-18", did: "Wrote this" });
    const tick = queueAction<{ done: boolean }>("test.entry.tick", {
      document: true,
      build: ({ done }) => ({
        method: "PUT",
        path: "/api/daily-entries/2026-12-18",
        body: { oneThingDone: done },
        label: "One Thing",
      }),
    });
    const merged = createSyncEngine({
      ...t.deps,
      documents: {
        isDocument: () => true,
        versions: { get: async () => null, set: async () => {} },
      },
    });
    // Same document, same action name as the queued save, so it merges.
    const { change } = changeFor(tick, { done: true }, t.deps.uuid);
    await merged.enqueue({ ...change, action: "test.entry" });
    expect((await t.store.list()).map((c) => c.body)).toEqual([
      { did: "Wrote this", oneThingDone: true },
    ]);
  });

  it("replaces an unsent save, then sends each save against the phone's last version", async () => {
    let version = 1;
    const t = await documentSetup((sent) =>
      sent.method === "PUT" ? { updatedAt: `2026-12-18T10:00:0${++version}.000Z` } : {},
    );
    const day = "2026-12-18";
    await queue(t, saveEntry, {
      date: day,
      did: "A",
      expectedUpdatedAt: "2026-12-18T10:00:01.000Z",
    });
    await queue(t, saveEntry, {
      date: day,
      did: "AB",
      expectedUpdatedAt: "2026-12-18T10:00:01.000Z",
    });
    expect(await t.store.list()).toHaveLength(1);

    await t.engine.flush();
    await queue(t, saveEntry, {
      date: day,
      did: "ABC",
      expectedUpdatedAt: "2026-12-18T10:00:01.000Z",
    });
    await t.engine.flush();
    expect(t.sent.map((s) => s.body)).toEqual([
      { did: "AB", expectedUpdatedAt: "2026-12-18T10:00:01.000Z" },
      { did: "ABC", expectedUpdatedAt: "2026-12-18T10:00:02.000Z" },
    ]);
  });

  it("keeps text typed while something is being sent, and sends it in the same run", async () => {
    const day = "2026-12-18";
    let typed = false;
    const t = await documentSetup(async () => {
      if (!typed) {
        typed = true;
        // The owner goes on writing while the first change is on its way.
        await queue(t, saveEntry, { date: day, did: "First words and more" });
      }
      return { updatedAt: "2026-12-18T10:00:05.000Z" };
    });
    await queue(t, complete, { id: "task-a", title: "A" });
    await queue(t, saveEntry, { date: day, did: "First words" });
    await t.engine.flush();
    expect(t.sent.at(-1)?.body).toMatchObject({ did: "First words and more" });
    expect(await t.store.list()).toEqual([]);
  });

  it("keeps one copy of a day's text while a conflict waits, and tries a stuck one again", async () => {
    const day = "2026-12-18";
    const t = await documentSetup((sent) =>
      sent.method === "PUT" ? conflict() : { did: "Web", updatedAt: "2026-12-18T11:00:00.000Z" },
    );
    await queue(t, saveEntry, { date: day, did: "Mine", expectedUpdatedAt: "old" });
    await t.engine.flush();
    await queue(t, saveEntry, { date: day, did: "Mine and more", expectedUpdatedAt: "old" });
    const [row, ...others] = await t.store.list();
    expect(others).toEqual([]);
    expect(row).toMatchObject({ issue: { kind: "conflict" }, body: { did: "Mine and more" } });

    await t.store.update(row!.id, { issue: { kind: "stuck", message: "x" }, attempts: 5 });
    await queue(t, saveEntry, { date: day, did: "Newest", expectedUpdatedAt: "old" });
    expect(await t.store.list()).toEqual([
      expect.objectContaining({
        issue: null,
        attempts: 0,
        body: { did: "Newest", expectedUpdatedAt: "old" },
      }),
    ]);
  });

  it("drops a save the server already holds, and keeps a real conflict for Keep mine", async () => {
    const server = { did: "Same", updatedAt: "2026-12-18T11:00:00.000Z" };
    const t = await documentSetup((sent) => (sent.method === "PUT" ? conflict() : server));
    await queue(t, saveEntry, { date: "2026-12-18", did: "Same", expectedUpdatedAt: "old" });
    await t.engine.flush();
    expect(await t.store.list()).toEqual([]);

    await queue(t, saveEntry, { date: "2026-12-18", did: "Mine", expectedUpdatedAt: "old" });
    await t.engine.flush();
    const [issue] = await t.store.list();
    expect(issue?.issue?.kind).toBe("conflict");

    await t.engine.keepMine(issue!.id);
    const [again] = await t.store.list();
    expect(again).toMatchObject({
      issue: null,
      body: { did: "Mine", expectedUpdatedAt: "2026-12-18T11:00:00.000Z" },
    });
    expect(again?.idempotencyKey).not.toBe(issue?.idempotencyKey);
  });
});

describe("temporary ids", () => {
  const temp = "tmp_00000000-0000-4000-8000-000000000001";

  it("finds them as whole path segments and whole string values only", () => {
    expect(
      tempIdsIn(`/api/tasks/${temp}/subtasks`, {
        projectId: temp,
        tags: [temp],
        note: `about ${temp}`,
      }),
    ).toEqual([temp]);
    expect(tempIdsIn("/api/tasks/cabc/complete", { note: `see ${temp}` })).toEqual([]);
  });

  it("replaces mapped ones and leaves the rest, including text that mentions one", () => {
    const ids = new Map([[temp, "creal"]]);
    expect(withRealIds(`/api/tasks/${temp}`, { id: temp, note: `about ${temp}` }, ids)).toEqual({
      path: "/api/tasks/creal",
      body: { id: "creal", note: `about ${temp}` },
    });
  });
});

describe("offline registry", () => {
  it("gives a create a temporary id and refuses a name declared twice", () => {
    const { change, createdId } = changeFor(
      createTask,
      { title: "A" },
      () => "11111111-1111-4111-8111-111111111111",
    );
    expect(createdId).toBe("tmp_11111111-1111-4111-8111-111111111111");
    expect(change).toEqual({
      action: "test.create",
      method: "POST",
      path: "/api/tasks",
      body: { title: "A" },
      label: "Task: A",
      createsId: createdId,
    });
    expect(() =>
      queueAction("test.create", { build: () => ({ method: "POST", path: "/x", label: "x" }) }),
    ).toThrow(/declared twice/);
  });
});

describe("local database", () => {
  it("creates its tables once and keeps settings", async () => {
    const db = memoryDb();
    await migrate(db);
    await migrate(db);
    expect(
      (await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version", []))?.user_version,
    ).toBe(1);
    const meta = keyValue(db, "meta");
    await meta.set("lastSyncedAt", "2026-12-18T10:00:00.000Z");
    await meta.set("lastSyncedAt", "2026-12-18T11:00:00.000Z");
    expect(await meta.get("lastSyncedAt")).toBe("2026-12-18T11:00:00.000Z");
    await meta.remove("lastSyncedAt");
    expect(await meta.get("lastSyncedAt")).toBeNull();
  });
});
