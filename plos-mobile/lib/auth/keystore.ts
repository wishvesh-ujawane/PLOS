import * as SecureStore from "expo-secure-store";
import type { SessionStore } from "./session";

/**
 * The session's place on the phone: Android Keystore-backed storage
 * (ARCHITECTURE §7.1a). This is the only file that reads or writes it.
 */
const KEY = "plos.session";

export const keystoreSessionStore: SessionStore = {
  read: () => SecureStore.getItemAsync(KEY),
  write: (value) => SecureStore.setItemAsync(KEY, value),
  clear: () => SecureStore.deleteItemAsync(KEY),
};
