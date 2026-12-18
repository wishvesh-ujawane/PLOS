import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { SqlDb, SqlValue } from "~/lib/store/database";

/** node:sqlite behind the same interface as expo-sqlite, for tests of the real SQL. */
export function memoryDb(): SqlDb & { raw: DatabaseSync } {
  const raw = new DatabaseSync(":memory:");
  const args = (params: SqlValue[]) => params as SQLInputValue[];
  return {
    raw,
    async execAsync(source) {
      raw.exec(source);
    },
    async runAsync(source, params) {
      const result = raw.prepare(source).run(...args(params));
      return { lastInsertRowId: Number(result.lastInsertRowid) };
    },
    async getAllAsync<T>(source: string, params: SqlValue[]) {
      return raw.prepare(source).all(...args(params)) as T[];
    },
    async getFirstAsync<T>(source: string, params: SqlValue[]) {
      return (raw.prepare(source).get(...args(params)) as T | undefined) ?? null;
    },
  };
}
