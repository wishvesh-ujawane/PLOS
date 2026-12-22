import { z } from "zod";
import { ApiError, isRetryable, type ApiClient } from "~/lib/api/client";
import {
  asRecord,
  editBase,
  loadItem,
  sameValue,
  sendEdit,
  updatedAtOf,
  type EditBase,
} from "./edit";
import { tempIdsIn, withRealIds } from "./temp-ids";

/**
 * Changes made on the phone and waiting to be sent (ARCHITECTURE §19.5,
 * PRD FR-MOB-04, FR-MOB-05). Pure: storage, the API, the clock and the random
 * source are passed in, so the rules are tested in Node.
 *
 * - Changes are sent one at a time, in the order they were made.
 * - Each carries its own Idempotency-Key, re-sent unchanged on a retry, so a
 *   change is never applied twice (API §3.6).
 * - A change the server can't take now (offline, 429, 5xx) holds the queue,
 *   so later changes never overtake it.
 * - A change the server refuses is set aside as a sync issue for the owner;
 *   the rest carry on, except changes that depend on an item it would create.
 * - An edit made in a form never replaces a newer value of the same field: see
 *   `NewChange.base` and edit.ts.
 */
export type ChangeMethod = "POST" | "PATCH" | "PUT" | "DELETE";

export interface SyncIssue {
  /**
   * conflict: changed elsewhere (409) · invalid: input refused (422) ·
   * stuck: PLOS failed on it several times · refused: anything else.
   */
  kind: "conflict" | "invalid" | "stuck" | "refused";
  /** The server's message, safe to show (API §5). */
  message: string;
  fields?: Record<string, string>;
}

export interface NewChange {
  /** The offline action's name, e.g. `task.complete` (features/<module>/offline.ts). */
  action: string;
  method: ChangeMethod;
  path: string;
  body: unknown;
  /** Shown in Sync issues, e.g. "Task: Renew passport" (DESIGN §17.2). */
  label: string;
  /** The temporary id of the item this change creates, if it creates one. */
  createsId: string | null;
  /**
   * An edit made in a form (`body` holds the changed fields): what it was made on.
   * Quick actions have none, nor do edits queued by app version 0.1.11 or older:
   * they are sent as they are.
   */
  base?: EditBase | null;
}

export interface QueuedChange extends NewChange {
  /** Local order: lower ids were made first. */
  id: number;
  idempotencyKey: string;
  createdAt: string;
  attempts: number;
  /** ISO time before which this change isn't sent again (backoff). */
  nextAttemptAt: string | null;
  issue: SyncIssue | null;
}

/** Where waiting changes live on the phone (lib/store implements it with SQLite). */
export interface OutboxStore {
  /** Every waiting change, oldest first, including those with an issue. */
  list(): Promise<QueuedChange[]>;
  add(change: NewChange & { idempotencyKey: string; createdAt: string }): Promise<QueuedChange>;
  update(
    id: number,
    patch: Partial<
      Pick<
        QueuedChange,
        "attempts" | "nextAttemptAt" | "issue" | "body" | "idempotencyKey" | "base"
      >
    >,
  ): Promise<void>;
  remove(id: number): Promise<void>;
  idMap(): Promise<Map<string, string>>;
  mapId(tempId: string, realId: string): Promise<void>;
}

/** Why a change left the queue without being applied, for a notice (DESIGN §17.2). */
export type DropReason = "deleted";

export type FlushResult =
  /** Nothing left that can be sent now; issues may remain. */
  | { status: "done" }
  /** Stopped at a change that may succeed later; try again from `retryAt`. */
  | { status: "waiting"; retryAt: string }
  /** The server no longer accepts this session (the app shows sign-in). */
  | { status: "signedOut" }
  /** The server no longer serves this app version (the app shows "Update required"). */
  | { status: "upgradeRequired" };

export interface SyncEngineDeps {
  store: OutboxStore;
  api: () => ApiClient;
  now: () => Date;
  /** A new random UUID, for idempotency keys. */
  uuid: () => string;
  /** A change was dropped because the item it changes no longer exists. */
  onDropped?: (change: QueuedChange, reason: DropReason) => void;
  /**
   * After a `409`, whether the server already holds this change (a re-send whose
   * first answer was lost and too large to replay, API §3.6). If so it's dropped
   * quietly; otherwise it becomes a conflict issue.
   */
  alreadyApplied?: (change: QueuedChange, api: ApiClient) => Promise<boolean>;
  /** The server took a change; `data` is its answer. The background task keeps these for the app. */
  onAccepted?: (change: QueuedChange, data: unknown) => Promise<void>;
  /** Autosaved documents (daily check-in, journal): see `DocumentRules`. */
  documents?: DocumentRules;
}

/**
 * Autosaved documents are saved with `expectedUpdatedAt` (API §3.5). The phone's
 * saves of one document follow each other, so each is sent against the version
 * the phone's previous save produced (or a newer one it has read). An unsent
 * save is replaced by the next one rather than queued behind it. After a `409`
 * the document is read again: if it already holds the change, the change is
 * dropped; otherwise it's a conflict, and "Keep mine" re-sends it against the
 * version just read (ARCHITECTURE §19.5).
 */
export interface DocumentRules {
  isDocument(change: Pick<QueuedChange, "action" | "method" | "path">): boolean;
  /** The body "Keep mine" sends, given the version the server has now. */
  keepMine?(path: string, mine: unknown, current: unknown): unknown;
  /** The last version this phone saved, by path. */
  versions: {
    get(path: string): Promise<string | null>;
    set(path: string, version: string): Promise<void>;
  };
}

export interface SyncEngine {
  /** Adds a change to the end of the queue. */
  enqueue(change: NewChange): Promise<QueuedChange>;
  /** Sends what can be sent now. Calls made while one is running share it. */
  flush(): Promise<FlushResult>;
  /** Sends an issue again, optionally with a corrected body (Keep mine / a fixed field). */
  retryIssue(id: number, body?: unknown): Promise<void>;
  /** Removes a change for good (Discard / Keep the server's). */
  discard(id: number): Promise<void>;
  /**
   * Keep mine: sends a conflicting change again. A document save or a form's edit
   * is re-based on the version the server has now; anything else is sent as it is.
   */
  keepMine(id: number): Promise<void>;
  /**
   * Every change not yet accepted, oldest first, naming items by their real id
   * once the server has created them. Screens lay these over saved answers.
   */
  waiting(): Promise<QueuedChange[]>;
}

/** Backoff after a failed send: 30 s, doubling, at most 15 minutes. */
export const RETRY_BASE_MS = 30_000;
export const RETRY_MAX_MS = 15 * 60_000;
/**
 * After this many failures inside PLOS (`500`), a change is set aside: one that
 * can never be saved must not hold back everything made after it.
 */
export const MAX_SERVER_FAILURES = 5;
const STUCK_MESSAGE = "PLOS couldn't save this after several tries.";

export function retryDelayMs(attempts: number, retryAfterSeconds?: number): number {
  const backoff = Math.min(RETRY_BASE_MS * 2 ** Math.max(0, attempts - 1), RETRY_MAX_MS);
  return Math.max(backoff, (retryAfterSeconds ?? 0) * 1000);
}

const anyJson = z.unknown();

function createdIdOf(data: unknown): string | null {
  if (data === null || typeof data !== "object" || !("id" in data)) return null;
  return typeof data.id === "string" ? data.id : null;
}

/** The body with `expectedUpdatedAt` set to the newer of its own and `known` (ISO times sort as text). */
function withVersion(body: unknown, known: string | null): unknown {
  const record = asRecord(body);
  if (!record || !known) return body;
  const own = typeof record.expectedUpdatedAt === "string" ? record.expectedUpdatedAt : null;
  return { ...record, expectedUpdatedAt: own && own > known ? own : known };
}

/** Whether the saved document already has every field this change sets. */
function documentHolds(body: unknown, saved: unknown): boolean {
  const change = asRecord(body);
  const current = asRecord(saved);
  if (!change || !current) return false;
  return Object.entries(change).every(
    ([key, value]) =>
      key === "expectedUpdatedAt" ||
      JSON.stringify(current[key] ?? null) === JSON.stringify(value ?? null),
  );
}

function issueFrom(error: ApiError): SyncIssue {
  // A 409 that names a field (a name already in use) is about what was typed, not a conflict.
  const invalid = error.status === 422 || (error.status === 409 && error.fields);
  const kind = invalid ? "invalid" : error.status === 409 ? "conflict" : "refused";
  return { kind, message: error.message, ...(error.fields ? { fields: error.fields } : {}) };
}

/** This phone's own last edits of an item: from which versions, to which, and what they set. */
interface Move {
  from: Set<string>;
  to: string;
  fields: Record<string, unknown>;
}

export function createSyncEngine(deps: SyncEngineDeps): SyncEngine {
  let running: Promise<FlushResult> | null = null;
  /** The change being sent right now; it's never replaced mid-send. */
  let sendingId: number | null = null;
  /**
   * By path, for as long as the app runs: the next edit of an item follows this
   * phone's last one without asking the server first. Losing it costs only a
   * refused try, after which the fields are compared.
   */
  const moves = new Map<string, Move>();
  const isDocument = (change: Pick<QueuedChange, "action" | "method" | "path">) =>
    deps.documents?.isDocument(change) ?? false;

  async function readDocument(path: string): Promise<unknown> {
    return (await deps.api().request(path, { schema: anyJson })).data;
  }

  /**
   * Reading the queue to change it, and picking the next change to send, take
   * turns: text typed while something is being sent is either in the copy that's
   * sent or stays queued behind it, never dropped with the row.
   */
  let turn: Promise<unknown> = Promise.resolve();
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const result = turn.then(work, work);
    turn = result.catch(() => undefined);
    return result;
  }

  async function run(): Promise<FlushResult> {
    const ids = await deps.store.idMap();
    // Items that won't exist until an issue is resolved; changes naming them wait too.
    const held = new Set<string>();
    /** Who creates each item that has no real id yet. */
    let creators = new Set<string>();
    let lastId = -1;

    for (;;) {
      // Read again each time, so changes made during a send are sent in the same run.
      const change = await inTurn(async () => {
        const changes = await deps.store.list();
        creators = new Set(changes.flatMap((c) => (c.createsId ? [c.createsId] : [])));
        const next = changes.find((c) => c.id > lastId) ?? null;
        sendingId = next?.id ?? null;
        return next;
      });
      if (!change) return { status: "done" };
      lastId = change.id;
      try {
        const stop = await sendOne(change, { ids, held, creators });
        if (stop) return stop;
      } finally {
        sendingId = null;
      }
    }
  }

  function noteMove(path: string, from: string, to: string, fields: Record<string, unknown>) {
    const last = moves.get(path);
    moves.set(
      path,
      last?.to === from
        ? { from: new Set([...last.from, from]), to, fields: { ...last.fields, ...fields } }
        : { from: new Set([from]), to, fields },
    );
  }

  /** The version to send an edit on: moved along with this phone's own edits before it. */
  function followed(path: string, base: EditBase): EditBase {
    const move = moves.get(path);
    if (!base.updatedAt || !move?.from.has(base.updatedAt)) return base;
    // Only when the owner had seen them: an edit made on older text is compared first.
    const seen = Object.entries(base.fields).every(
      ([key, value]) => !(key in move.fields) || sameValue(value, move.fields[key]),
    );
    return seen ? { ...base, updatedAt: move.to } : base;
  }

  /**
   * An edit takes over its fields from earlier edits of the same item that were set
   * aside: the owner has typed a newer value since. It also takes what those were
   * made on, so a value from another device that nobody has seen still asks, once.
   */
  function takeOver(change: QueuedChange, ids: ReadonlyMap<string, string>) {
    return inTurn(async () => {
      const pathOf = (c: QueuedChange) => withRealIds(c.path, null, ids).path;
      const patch = asRecord(change.body);
      const aside = (await deps.store.list()).filter(
        (c) => c.id < change.id && c.issue && c.base && pathOf(c) === pathOf(change),
      );
      // The newest first, so the oldest one's starting point is what remains.
      for (const earlier of aside.reverse()) {
        const fields = asRecord(earlier.body);
        if (!patch || !fields || !change.base || !earlier.base) continue;
        const taken = Object.keys(patch).filter((key) => key in fields);
        if (taken.length === 0) continue;
        const versions = [change.base.updatedAt, earlier.base.updatedAt].filter((v) => v !== null);
        const base: EditBase = {
          updatedAt: versions.sort()[0] ?? null,
          fields: { ...change.base.fields },
        };
        for (const key of taken) base.fields[key] = earlier.base.fields[key];
        change = { ...change, base };
        await deps.store.update(change.id, { base });
        const rest = Object.fromEntries(
          Object.entries(fields).filter(([key]) => !taken.includes(key)),
        );
        if (Object.keys(rest).length === 0) await deps.store.remove(earlier.id);
        else await deps.store.update(earlier.id, { body: rest });
      }
      return change;
    });
  }

  /** Sends one change. Returns why the run must stop, or null to go on with the next. */
  async function sendOne(
    change: QueuedChange,
    { ids, held, creators }: { ids: Map<string, string>; held: Set<string>; creators: Set<string> },
  ): Promise<FlushResult | null> {
    if (change.issue) {
      if (change.createsId) held.add(change.createsId);
      return null;
    }
    const now = deps.now();
    if (change.nextAttemptAt && new Date(change.nextAttemptAt) > now) {
      return { status: "waiting", retryAt: change.nextAttemptAt };
    }

    const unresolved = tempIdsIn(change.path, change.body).filter((id) => !ids.has(id));
    if (unresolved.some((id) => held.has(id))) {
      if (change.createsId) held.add(change.createsId);
      return null;
    }
    // Its creator left the queue without creating the item (deleted elsewhere).
    if (unresolved.some((id) => !creators.has(id))) {
      await deps.store.remove(change.id);
      deps.onDropped?.(change, "deleted");
      return null;
    }

    const edit = change.base ? await takeOver(change, ids) : null;
    const request = withRealIds(change.path, change.body, ids);
    if (isDocument(change) && deps.documents) {
      request.body = withVersion(request.body, await deps.documents.versions.get(request.path));
    }
    const send = async (body: unknown, idempotencyKey: string) =>
      (
        await deps.api().request(request.path, {
          method: change.method,
          ...(body !== undefined && body !== null ? { body } : {}),
          schema: anyJson,
          idempotencyKey,
        })
      ).data;
    try {
      if (edit?.base) {
        await sendQueuedEdit({ ...edit, ...request, base: edit.base }, send);
        return null;
      }
      const data = await send(request.body, change.idempotencyKey);
      const version = updatedAtOf(data);
      if (isDocument(change) && deps.documents && version) {
        await deps.documents.versions.set(request.path, version);
      }
      if (change.createsId) {
        const realId = createdIdOf(data);
        if (realId) {
          await deps.store.mapId(change.createsId, realId);
          ids.set(change.createsId, realId);
          // Until now it was shown with this phone's time as its version.
          if (version) noteMove(`${request.path}/${realId}`, change.createdAt, version, {});
        }
      }
      await deps.onAccepted?.({ ...change, path: request.path, body: request.body }, data);
      await deps.store.remove(change.id);
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      if (isRetryable(error)) {
        const attempts = change.attempts + 1;
        // Only PLOS's own failure on this change counts, not being offline or busy.
        if (error.status === 500 && error.code === "INTERNAL" && attempts >= MAX_SERVER_FAILURES) {
          await deps.store.update(change.id, {
            attempts,
            nextAttemptAt: null,
            issue: { kind: "stuck", message: STUCK_MESSAGE },
          });
          if (change.createsId) held.add(change.createsId);
          return null;
        }
        const retryAt = new Date(
          now.getTime() + retryDelayMs(attempts, error.retryAfterSeconds),
        ).toISOString();
        await deps.store.update(change.id, { attempts, nextAttemptAt: retryAt });
        return { status: "waiting", retryAt };
      }
      if (error.status === 401) return { status: "signedOut" };
      if (error.status === 426) return { status: "upgradeRequired" };
      if (error.status === 404) {
        await deps.store.remove(change.id);
        deps.onDropped?.(change, "deleted");
        return null;
      }
      if (error.status === 409 && isDocument(change)) {
        // If it can't be read now, it's treated as a conflict: nothing is dropped unchecked.
        const saved = await readDocument(request.path).catch(() => null);
        if (documentHolds(request.body, saved)) {
          const version = updatedAtOf(saved);
          if (version && deps.documents) await deps.documents.versions.set(request.path, version);
          await deps.store.remove(change.id);
          return null;
        }
      } else if (error.status === 409 && deps.alreadyApplied) {
        if (await deps.alreadyApplied(change, deps.api())) {
          await deps.store.remove(change.id);
          return null;
        }
      }
      await deps.store.update(change.id, { issue: issueFrom(error) });
      if (change.createsId) held.add(change.createsId);
    }
    return null;
  }

  /**
   * Sends an edit made in a form, checked against the version it was made on. When
   * a field was also changed elsewhere, only that field is set aside for the owner;
   * the rest of the edit is saved.
   */
  async function sendQueuedEdit(
    change: QueuedChange & { base: EditBase },
    send: (body: unknown, idempotencyKey: string) => Promise<unknown>,
  ): Promise<void> {
    const { path } = change;
    const patch = asRecord(change.body) ?? {};
    const load = () => loadItem(deps.api(), path);
    const saved = async (fields: Record<string, unknown>, data: unknown, on: string | null) => {
      const version = updatedAtOf(data);
      if (on && version) noteMove(path, on, version, fields);
      await deps.onAccepted?.({ ...change, body: fields }, data);
    };

    const result = await sendEdit({
      patch,
      base: followed(path, change.base),
      // A re-send of the same body keeps its key; a second try has another body.
      send: (body, again) => send(body, again ? deps.uuid() : change.idempotencyKey),
      load,
    });
    if (result.status === "saved") {
      await saved(patch, result.data, result.sentOn);
      await deps.store.remove(change.id);
      return;
    }
    const part = (keys: string[]) =>
      Object.fromEntries(Object.entries(patch).filter(([key]) => keys.includes(key)));
    if (result.send.length > 0) {
      const rest = part(result.send);
      const sent = await sendEdit({
        patch: rest,
        base: editBase(result.current, rest),
        send: (body) => send(body, deps.uuid()),
        load,
      });
      // Changed yet again in between: all of it waits for the owner.
      if (sent.status === "clash") throw sent.error;
      await saved(rest, sent.data, sent.sentOn);
    }
    await deps.store.update(change.id, {
      body: part(result.clashes),
      issue: issueFrom(result.error),
    });
  }

  const engine: SyncEngine = {
    enqueue(change) {
      return inTurn(async () => {
        const unsent = isDocument(change)
          ? (await deps.store.list())
              .filter((c) => c.action === change.action && c.path === change.path)
              .at(-1)
          : undefined;
        // The newest save of a document joins one that isn't sent yet, so there is
        // one copy of the owner's text: a partial save (the Board's One Thing tick)
        // keeps the earlier fields. One that may have reached the server (being
        // sent, or tried before) is left as it is.
        const joins =
          unsent && unsent.id !== sendingId && (unsent.issue !== null || unsent.attempts === 0);
        if (unsent && joins) {
          const body = { ...(asRecord(unsent.body) ?? {}), ...(asRecord(change.body) ?? {}) };
          // A conflict still waits for the owner's choice. Any other refusal was about
          // the old text, so the new one is tried again.
          const again =
            unsent.issue && unsent.issue.kind !== "conflict"
              ? { issue: null, attempts: 0, nextAttemptAt: null, idempotencyKey: deps.uuid() }
              : {};
          await deps.store.update(unsent.id, { body, ...again });
          return { ...unsent, body, ...again };
        }
        return deps.store.add({
          ...change,
          idempotencyKey: deps.uuid(),
          createdAt: deps.now().toISOString(),
        });
      });
    },

    flush() {
      running ??= run().finally(() => {
        running = null;
      });
      return running;
    },

    async retryIssue(id, body) {
      // The refused send was never stored by the server, but a corrected body
      // must not reuse the key: the server would see one key with two bodies.
      await deps.store.update(id, {
        issue: null,
        attempts: 0,
        nextAttemptAt: null,
        idempotencyKey: deps.uuid(),
        ...(body !== undefined ? { body } : {}),
      });
    },

    async discard(id) {
      await deps.store.remove(id);
    },

    async keepMine(id) {
      const change = (await deps.store.list()).find((c) => c.id === id);
      if (!change) return;
      if (!isDocument(change) && !change.base) return engine.retryIssue(id);
      const ids = await deps.store.idMap();
      const { path } = withRealIds(change.path, null, ids);
      if (change.base) {
        const now = await loadItem(deps.api(), path).catch((error: unknown) => {
          // Deleted elsewhere: sending it says so and drops it (DESIGN §17.2).
          if (error instanceof ApiError && error.status === 404) return null;
          throw error;
        });
        // The owner has decided over the value the server has now, and no later one.
        if (now) await deps.store.update(id, { base: editBase(now, asRecord(change.body) ?? {}) });
        return engine.retryIssue(id);
      }
      const saved = await readDocument(path);
      const current = updatedAtOf(saved);
      await inTurn(async () => {
        // Read again: more may have been typed while the other version was fetched.
        const latest = (await deps.store.list()).find((c) => c.id === id);
        if (!latest) return;
        const mine = deps.documents?.keepMine?.(path, latest.body, saved) ?? latest.body;
        const rest = Object.fromEntries(
          Object.entries(asRecord(mine) ?? {}).filter(([key]) => key !== "expectedUpdatedAt"),
        );
        await engine.retryIssue(id, current ? { ...rest, expectedUpdatedAt: current } : rest);
      });
    },

    async waiting() {
      const [ids, changes] = await Promise.all([deps.store.idMap(), deps.store.list()]);
      return changes.map((change) => ({
        ...change,
        ...withRealIds(change.path, change.body, ids),
      }));
    },
  };
  return engine;
}
