import { getRandomBytes } from "expo-crypto";
import * as SQLite from "expo-sqlite";
import { databaseKeyStore } from "~/lib/auth/keystore";
import { migrate, type SqlDb } from "./database";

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

let opening: Promise<SqlDb> | null = null;
let open: SQLite.SQLiteDatabase | null = null;

/** The database, opened once per app run and migrated to the current tables. */
export function appDatabase(): Promise<SqlDb> {
  opening ??= (async () => {
    const key = await databaseKey();
    try {
      open = await openWithKey(key);
    } catch {
      // The key no longer opens the file (the Keystore was reset, e.g. by a restore
      // from backup). Its contents can't be read by anyone, so it's replaced.
      await SQLite.deleteDatabaseAsync(NAME).catch(() => undefined);
      open = await openWithKey(key);
    }
    await migrate(open);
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
