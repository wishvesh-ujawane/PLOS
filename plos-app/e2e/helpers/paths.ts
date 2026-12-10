import path from "node:path";

/** Shared E2E settings, used by the Playwright config and the global setup. */
export const BASE_URL =
  process.env.NEXT_PUBLIC_APP_URL ?? `http://localhost:${Number(process.env.PORT ?? 3000)}`;

/**
 * Signed-in browser state for the E2E user. The global setup creates the session
 * directly in the test database, so specs never hit the sign-in rate limits.
 */
export const STATE_FILE = path.join(__dirname, "..", ".auth", "session.json");
