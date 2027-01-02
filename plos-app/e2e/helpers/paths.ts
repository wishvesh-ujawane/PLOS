import path from "node:path";

/** Shared E2E settings, used by the Playwright config and the global setup. */
export const BASE_URL =
  process.env.NEXT_PUBLIC_APP_URL ?? `http://localhost:${Number(process.env.PORT ?? 3000)}`;

/**
 * Signed-in browser state for the E2E user. The global setup creates the session
 * directly in the test database, so specs never hit the sign-in rate limits.
 */
export const STATE_FILE = path.join(__dirname, "..", ".auth", "session.json");

/**
 * The fake Supabase Storage (`support/fake-storage.ts`). The web server is pointed at it,
 * so it keeps files as the hosted one would; it only runs while `v2-files.spec.ts` does.
 */
export const STORAGE_PORT = 54399;
export const STORAGE_URL = `http://127.0.0.1:${STORAGE_PORT}`;
