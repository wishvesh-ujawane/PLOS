/**
 * Session cookie name, shared by the proxy (edge-safe) and the session module.
 * The cookie holds a 256-bit random token; the database stores only its SHA-256.
 */
export const SESSION_COOKIE = "plos_session";
