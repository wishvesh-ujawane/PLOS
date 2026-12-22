import { describe, expect, it, vi } from "vitest";
import { ApiError, type ApiClient } from "~/lib/api/client";
import { migrate, outboxStore } from "~/lib/store/database";
import { memoryDb } from "~/tests/memory-db";
import { createSyncEngine, type QueuedChange, type SyncEngineDeps } from "./outbox";
import { changeFor, madeOn, queueAction } from "./registry";

/** Edits made in forms and waiting in the queue (ARCHITECTURE §19.5, API §3.5). */
interface Item {
  id: string;
  title: string;
  notes: string | null;
  updatedAt?: string;
}
const NOW = new Date("2026-12-22T10:00:00.000Z");
const at = (minute: number) => `2026-12-22T09:${String(minute).padStart(2, "0")}:00.000Z`;
const PATH = "/api/tasks/t1";
const first: Item = { id: "t1", title: "Old", notes: null, updatedAt: at(1) };

const edit = queueAction<{ patch: Partial<Item>; from?: Item }>("test.edit", {
  build: ({ patch, from }) => ({
    method: "PATCH",
    path: PATH,
    body: patch,
    label: "Task: Old",
    ...madeOn(from, patch),
  }),
});

/** A server with one task that checks versions as plos-app does. */
async function setup(start: Item = first) {
  const db = memoryDb();
  await migrate(db);
  const store = outboxStore(db);
  let item = start;
  let minute = 1;
  const change = (patch: Partial<Item>) => {
    item = { ...item, ...patch, updatedAt: at(++minute) };
    return item;
  };
  const patches: { body: Record<string, unknown>; key: string | undefined }[] = [];
  /** What happens to the next requests instead; an Error is thrown after the change is applied. */
  const lost: Error[] = [];
  const request = vi.fn(
    async (
      path: string,
      options: { method?: string; body?: Record<string, unknown>; idempotencyKey?: string },
    ) => {
      if (options.method !== "PATCH") return { data: item, meta: undefined };
      const { expectedUpdatedAt, ...patch } = options.body ?? {};
      patches.push({ body: options.body ?? {}, key: options.idempotencyKey });
      if (patch.title === "Taken")
        throw new ApiError("CONFLICT", "Taken.", 409, { fields: { title: "Already in use." } });
      if (expectedUpdatedAt && expectedUpdatedAt !== item.updatedAt)
        throw new ApiError("CONFLICT", `Changed since: ${path}`, 409);
      const data = change(patch);
      const failure = lost.shift();
      if (failure) throw failure;
      return { data, meta: undefined };
    },
  );
  let counter = 0;
  let clock = NOW;
  const accepted: unknown[] = [];
  const deps: SyncEngineDeps = {
    store,
    api: () => ({ request }) as unknown as ApiClient,
    now: () => clock,
    uuid: () => `key-${++counter}`,
    onAccepted: async (sent: QueuedChange) => void accepted.push(sent.body),
  };
  let engine = createSyncEngine(deps);
  return {
    store,
    patches,
    accepted,
    lost,
    item: () => item,
    /** The task is changed on another device. */
    elsewhere: change,
    queue: (patch: Partial<Item>, from?: Item) =>
      engine.enqueue(changeFor(edit, { patch, ...(from ? { from } : {}) }, deps.uuid).change),
    flush: () => engine.flush(),
    keepMine: (id: number) => engine.keepMine(id),
    /** The app is closed and opened again, an hour later. */
    restart: () => {
      clock = new Date(clock.getTime() + 60 * 60_000);
      engine = createSyncEngine(deps);
    },
    waiting: async () =>
      (await store.list()).map((c) => ({ body: c.body, issue: c.issue?.kind ?? null })),
  };
}

describe("a queued edit from a form", () => {
  it("keeps a newer value of the same field and waits for the owner", async () => {
    const t = await setup();
    await t.queue({ title: "Mine" }, first);
    t.elsewhere({ title: "Theirs" });
    await t.flush();
    expect(t.item().title).toBe("Theirs");
    expect(await t.waiting()).toEqual([{ body: { title: "Mine" }, issue: "conflict" }]);

    // Keep mine: over the version the owner decided about, with a new key.
    const [issue] = await t.store.list();
    await t.keepMine(issue!.id);
    await t.flush();
    expect(t.item().title).toBe("Mine");
    expect(await t.waiting()).toEqual([]);
    expect(new Set(t.patches.map((p) => p.key)).size).toBe(t.patches.length);
  });

  it("is saved on the fresh version when only other fields changed", async () => {
    const t = await setup();
    await t.queue({ title: "Mine" }, first);
    t.elsewhere({ notes: "Theirs" });
    await t.flush();
    expect(t.item()).toMatchObject({ title: "Mine", notes: "Theirs" });
    expect(await t.waiting()).toEqual([]);
    // What the app lays over saved answers is the edit alone, without its version.
    expect(t.accepted).toEqual([{ title: "Mine" }]);
  });

  it("saves the fields that are free and asks only about the other one", async () => {
    const t = await setup();
    await t.queue({ title: "Mine", notes: "Mine too" }, first);
    t.elsewhere({ title: "Theirs" });
    await t.flush();
    expect(t.item()).toMatchObject({ title: "Theirs", notes: "Mine too" });
    expect(await t.waiting()).toEqual([{ body: { title: "Mine" }, issue: "conflict" }]);
  });

  it("doesn't clash with this phone's own edit before it", async () => {
    const t = await setup();
    await t.queue({ title: "One" }, first);
    // Made offline: the form showed the first edit, still with the version last read.
    await t.queue({ title: "Two", notes: "Added" }, { ...first, title: "One" });
    await t.flush();
    expect(t.item()).toMatchObject({ title: "Two", notes: "Added" });
    expect(await t.waiting()).toEqual([]);
    expect(t.patches).toHaveLength(2);
  });

  it("doesn't clash with it after a restart either, when the phone forgot the new version", async () => {
    const t = await setup();
    await t.queue({ title: "One" }, first);
    await t.flush();
    t.restart();
    await t.queue({ title: "Two" }, { ...first, title: "One" });
    await t.flush();
    expect(t.item().title).toBe("Two");
    expect(await t.waiting()).toEqual([]);
  });

  it("still sees another device's change between two of this phone's edits", async () => {
    const t = await setup();
    await t.queue({ title: "One" }, first);
    await t.queue({ notes: "Mine" }, { ...first, title: "One" });
    t.elsewhere({ notes: "Theirs" });
    await t.flush();
    // The first edit was saved on the newer version; the second must not follow it blindly.
    expect(t.item()).toMatchObject({ title: "One", notes: "Theirs" });
    expect(await t.waiting()).toEqual([{ body: { notes: "Mine" }, issue: "conflict" }]);
  });

  it("asks once when the owner edits a field that already waits, whatever was read since", async () => {
    const t = await setup();
    await t.queue({ title: "Mine" }, first);
    const theirs = t.elsewhere({ title: "Theirs" });
    await t.flush();
    // The list was refreshed: the form shows "Mine" (waiting) on the newest version.
    await t.queue({ title: "Mine, longer" }, { ...theirs, title: "Mine" });
    await t.flush();
    expect(t.item().title).toBe("Theirs");
    expect(await t.waiting()).toEqual([{ body: { title: "Mine, longer" }, issue: "conflict" }]);
  });

  it("isn't applied twice or reported when its first answer was lost", async () => {
    const t = await setup();
    await t.queue({ title: "Mine" }, first);
    t.lost.push(new ApiError("NETWORK", "You're offline.", 0));
    expect((await t.flush()).status).toBe("waiting");
    t.restart();
    expect(await t.flush()).toEqual({ status: "done" });
    expect(t.item()).toMatchObject({ title: "Mine", updatedAt: at(2) });
    expect(await t.waiting()).toEqual([]);
  });

  it("shows a name already in use as that field's error, and tries a corrected one", async () => {
    const t = await setup();
    await t.queue({ title: "Taken" }, first);
    await t.flush();
    const [issue] = await t.store.list();
    expect(issue?.issue).toMatchObject({ kind: "invalid", fields: { title: "Already in use." } });

    await t.queue({ title: "Free" }, { ...first, title: "Taken" });
    await t.flush();
    expect(t.item().title).toBe("Free");
    expect(await t.waiting()).toEqual([]);
  });

  it("sends an edit queued by an older app version, or a quick action, as it is", async () => {
    const t = await setup();
    await t.queue({ title: "Mine" });
    t.elsewhere({ notes: "Theirs" });
    await t.flush();
    expect(t.patches.map((p) => p.body)).toEqual([{ title: "Mine" }]);
    expect(t.item()).toMatchObject({ title: "Mine", notes: "Theirs" });
  });
});

it("keeps changes queued before the update that added the edit's starting point", async () => {
  const db = memoryDb();
  // The tables of app version 0.1.11, with one change waiting.
  await db.execAsync(`CREATE TABLE outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, action TEXT NOT NULL,
    method TEXT NOT NULL, path TEXT NOT NULL, body TEXT, label TEXT NOT NULL, creates_id TEXT,
    idempotency_key TEXT NOT NULL, created_at TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
    next_attempt_at TEXT, issue TEXT);
    INSERT INTO outbox (action, method, path, body, label, idempotency_key, created_at)
    VALUES ('task.update', 'PATCH', '${PATH}', '{"title":"Mine"}', 'Task: Mine', 'k1', '${at(1)}');
    PRAGMA user_version = 1;`);
  await migrate(db);
  await migrate(db);
  expect(await outboxStore(db).list()).toMatchObject([
    { path: PATH, body: { title: "Mine" }, base: null, issue: null },
  ]);
});
