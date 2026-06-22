/**
 * Edge-safe cookie-name constants.
 *
 * Kept in a tiny, dependency-free module so `src/middleware.ts` (Edge runtime)
 * can import the canonical session cookie name without pulling in
 * `auth-cookie.ts` — which imports `node:crypto` and the Prisma client and
 * therefore can't run on the Edge.
 *
 * Both this file and `auth-cookie.ts` must agree on the literal values.
 */

/** The single, environment-independent session cookie name. */
export const SESSION_COOKIE_NAME = "plos.session-token";

/**
 * Legacy NextAuth default cookie names we may still encounter on returning
 * users. Read in middleware so a stale legacy cookie can still gate access
 * during the migration window; cleared on sign-out.
 */
export const LEGACY_SESSION_COOKIE_NAMES = [
  "__Secure-authjs.session-token",
  "authjs.session-token",
] as const;

/** Every cookie name that should count as "user has a session". */
export const SESSION_COOKIE_NAMES = [
  SESSION_COOKIE_NAME,
  ...LEGACY_SESSION_COOKIE_NAMES,
] as const;
