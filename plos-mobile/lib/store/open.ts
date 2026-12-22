import { getRandomBytes } from "expo-crypto";
import * as SQLite from "expo-sqlite";
import { databaseKeyStore } from "~/lib/auth/keystore";
import { keyValue, migrate, type SqlDb } from "./database";

/**
 * Opens the phone's encrypted database (PRD FR-MOB-13, ARCHITECTURE §19.5):
 * SQLCipher, with a random 256-bit key kept in the Keystore. The only file
 * that opens or deletes it.
 */
const NAME = "plos.db";

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

async function databaseKey(): Promise<string> {
  const saved = await databaseKeyStore.read();
  if (saved && /^[0-9a-f]{64}$/.test(saved)) return saved;
  const created = hex(getRandomBytes(32));
  await databaseKeyStore.write(created);
  return created;
}

async function openWithKey(key: string): Promise<SQLite.SQLiteDatabase> {
  const db = await SQLite.openDatabaseAsync(NAME);
  // The key must be set before anything else touches the file; it's 64 hex
  // characters made here, never user input.
  await db.execAsync(`PRAGMA key = "x'${key}'";`);
  // Reading the schema fails if the key doesn't open the file.
  await db.getFirstAsync("SELECT count(*) FROM sqlite_master", []);
  return db;
}

/** SQLite's answer when the key doesn't open the file (SQLITE_NOTADB, 26). */
function isWrongKey(error: unknown): boolean {
  return error instanceof Error && /not a database|NOTADB|code 26\b/i.test(error.message);
}

/** The `meta` key set when the saved data had to be replaced, so the app can say so. */
export const RESET_KEY = "savedDataReset";

let opening: Promise<SqlDb> | null = null;
let open: SQLite.SQLiteDatabase | null = null;

/** The database, opened once per app run and migrated to the current tables. */
export function appDatabase(): Promise<SqlDb> {
  opening ??= (async () => {
    const key = await databaseKey();
    let replaced = false;
    try {
      open = await openWithKey(key);
    } catch (error) {
      // Busy, full or another passing failure: the file may hold unsent changes, so
      // it's never touched. The app offers to try again.
      if (!isWrongKey(error)) throw error;
      // The key no longer opens the file (the Keystore was reset, e.g. by a restore
      // from backup). Its contents can't be read by anyone, so it's replaced.
      await SQLite.deleteDatabaseAsync(NAME).catch(() => undefined);
      open = await openWithKey(key);
      replaced = true;
    }
    await migrate(open);
    if (replaced) await keyValue(open, "meta").set(RESET_KEY, new Date().toISOString());
    return open;
  })().catch((error: unknown) => {
    opening = null;
    throw error;
  });
  return opening;
}

/** Erases everything saved on the phone (sign-out, or another account signing in). */
export async function wipeAppDatabase(): Promise<void> {
  await opening?.catch(() => undefined);
  await open?.closeAsync().catch(() => undefined);
  open = null;
  opening = null;
  await SQLite.deleteDatabaseAsync(NAME).catch(() => undefined);
  await databaseKeyStore.clear();
}
