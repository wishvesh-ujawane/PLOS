import * as SecureStore from "expo-secure-store";
import type { SessionStore } from "./session";

/**
 * Android Keystore-backed storage (ARCHITECTURE §7.1a, §19.1): the session and
 * the local database's key. This is the only file that reads or writes it.
 */
const KEY = "plos.session";
const DATABASE_KEY = "plos.database-key";

export const keystoreSessionStore: SessionStore = {
  read: () => SecureStore.getItemAsync(KEY),
  write: (value) => SecureStore.setItemAsync(KEY, value),
  clear: () => SecureStore.deleteItemAsync(KEY),
};

/** The encryption key of the local database (lib/store/open.ts). */
export const databaseKeyStore = {
  read: () => SecureStore.getItemAsync(DATABASE_KEY),
  write: (value: string) => SecureStore.setItemAsync(DATABASE_KEY, value),
  clear: () => SecureStore.deleteItemAsync(DATABASE_KEY),
};
