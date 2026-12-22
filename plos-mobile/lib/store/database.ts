import type { EditBase } from "~/lib/sync/edit";
import type { NewChange, OutboxStore, QueuedChange, SyncIssue } from "~/lib/sync/outbox";

/**
 * The phone's local database (ARCHITECTURE §19.5): the saved copy of server
 * answers, the waiting changes, the temporary-id map and app settings. Written
 * against the small part of expo-sqlite it needs, so the SQL is tested in Node
 * with node:sqlite.
 */
export type SqlValue = string | number | null;

export interface SqlDb {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, params: SqlValue[]): Promise<{ lastInsertRowId: number }>;
  getAllAsync<T>(source: string, params: SqlValue[]): Promise<T[]>;
  getFirstAsync<T>(source: string, params: SqlValue[]): Promise<T | null>;
}

/** Bump with a new step in `STEPS` whenever the tables change. */
const STEPS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS query_cache (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS id_map (temp_id TEXT PRIMARY KEY NOT NULL, real_id TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS outbox (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     action TEXT NOT NULL,
     method TEXT NOT NULL,
     path TEXT NOT NULL,
     body TEXT,
     label TEXT NOT NULL,
     creates_id TEXT,
     idempotency_key TEXT NOT NULL,
     created_at TEXT NOT NULL,
     attempts INTEGER NOT NULL DEFAULT 0,
     next_attempt_at TEXT,
     issue TEXT
   );`,
  // What a form's edit was made on (lib/sync/edit.ts). Changes queued before have none.
  "ALTER TABLE outbox ADD COLUMN base TEXT;",
];

export async function migrate(db: SqlDb): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version", []);
  const current = row?.user_version ?? 0;
  for (let step = current; step < STEPS.length; step++) {
    try {
      // In one transaction: a step cut short must be able to run again.
      // PRAGMA takes no bound parameters; `step + 1` is a number from this file.
      await db.execAsync(`BEGIN; ${STEPS[step]} PRAGMA user_version = ${step + 1}; COMMIT;`);
    } catch (error) {
      // Fails when the transaction never began; the step's own error is the one to report.
      await db.execAsync("ROLLBACK").catch(() => undefined);
      throw error;
    }
  }
}

/** A string key-value table (`query_cache`, `meta`). */
export interface KeyValue {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export function keyValue(db: SqlDb, table: "query_cache" | "meta"): KeyValue {
  return {
    async get(key) {
      const row = await db.getFirstAsync<{ value: string }>(
        `SELECT value FROM ${table} WHERE key = ?`,
        [key],
      );
      return row?.value ?? null;
    },
    async set(key, value) {
      await db.runAsync(
        `INSERT INTO ${table} (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        [key, value],
      );
    },
    async remove(key) {
      await db.runAsync(`DELETE FROM ${table} WHERE key = ?`, [key]);
    },
  };
}

interface OutboxRow {
  id: number;
  action: string;
  method: QueuedChange["method"];
  path: string;
  body: string | null;
  label: string;
  creates_id: string | null;
  idempotency_key: string;
  created_at: string;
  attempts: number;
  next_attempt_at: string | null;
  issue: string | null;
  base: string | null;
}

function toChange(row: OutboxRow): QueuedChange {
  return {
    id: row.id,
    action: row.action,
    method: row.method,
    path: row.path,
    body: row.body === null ? null : (JSON.parse(row.body) as unknown),
    label: row.label,
    createsId: row.creates_id,
    idempotencyKey: row.idempotency_key,
    createdAt: row.created_at,
    attempts: row.attempts,
    nextAttemptAt: row.next_attempt_at,
    issue: row.issue === null ? null : (JSON.parse(row.issue) as SyncIssue),
    // Written only by `add` and `update` below.
    base: row.base === null ? null : (JSON.parse(row.base) as EditBase),
  };
}

const COLUMNS: Record<string, string> = {
  attempts: "attempts",
  nextAttemptAt: "next_attempt_at",
  issue: "issue",
  body: "body",
  idempotencyKey: "idempotency_key",
  base: "base",
};

export function outboxStore(db: SqlDb): OutboxStore {
  return {
    async list() {
      const rows = await db.getAllAsync<OutboxRow>("SELECT * FROM outbox ORDER BY id", []);
      return rows.map(toChange);
    },

    async add(change: NewChange & { idempotencyKey: string; createdAt: string }) {
      const { lastInsertRowId } = await db.runAsync(
        `INSERT INTO outbox (action, method, path, body, label, creates_id, idempotency_key, created_at, base)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          change.action,
          change.method,
          change.path,
          change.body === null || change.body === undefined ? null : JSON.stringify(change.body),
          change.label,
          change.createsId,
          change.idempotencyKey,
          change.createdAt,
          change.base ? JSON.stringify(change.base) : null,
        ],
      );
      return { ...change, id: lastInsertRowId, attempts: 0, nextAttemptAt: null, issue: null };
    },

    async update(id, patch) {
      const sets: string[] = [];
      const values: SqlValue[] = [];
      for (const [key, value] of Object.entries(patch)) {
        const column = COLUMNS[key];
        if (!column || value === undefined) continue;
        sets.push(`${column} = ?`);
        if (key === "issue" || key === "body" || key === "base") {
          values.push(value === null ? null : JSON.stringify(value));
        } else {
          values.push(value as SqlValue);
        }
      }
      if (sets.length === 0) return;
      await db.runAsync(`UPDATE outbox SET ${sets.join(", ")} WHERE id = ?`, [...values, id]);
    },

    async remove(id) {
      await db.runAsync("DELETE FROM outbox WHERE id = ?", [id]);
    },

    async idMap() {
      const rows = await db.getAllAsync<{ temp_id: string; real_id: string }>(
        "SELECT temp_id, real_id FROM id_map",
        [],
      );
      return new Map(rows.map((r) => [r.temp_id, r.real_id]));
    },

    async mapId(tempId, realId) {
      await db.runAsync(
        "INSERT INTO id_map (temp_id, real_id) VALUES (?, ?) ON CONFLICT(temp_id) DO NOTHING",
        [tempId, realId],
      );
    },
  };
}
