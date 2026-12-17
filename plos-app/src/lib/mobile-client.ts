/**
 * The Android app as an API client (ARCHITECTURE §7.1a, §19.4; API §8.4).
 * Dependency-free so the proxy and the route wrapper share it.
 */
export const MOBILE_TOKEN_PREFIX = "plos_ms_";
export const CLIENT_HEADER = "x-plos-client";

/**
 * Oldest Android `versionCode` this server still serves. Raise it only in the
 * change that removes something older apps need, and only after a newer APK
 * has been released (ARCHITECTURE §19.4).
 */
export const MIN_ANDROID_VERSION_CODE = 1;

/** The app's session token from `Authorization: Bearer plos_ms_…`, or `null`. */
export function mobileBearerToken(req: Request): string | null {
  const match = /^Bearer\s+(\S+)$/i.exec((req.headers.get("authorization") ?? "").trim());
  const token = match?.[1];
  return token?.startsWith(MOBILE_TOKEN_PREFIX) ? token : null;
}

/** `android/<versionCode>` → the version code; `null` when missing or malformed. */
export function parseClientVersion(header: string | null): number | null {
  const match = /^android\/([1-9]\d{0,8})$/.exec(header?.trim() ?? "");
  return match ? Number(match[1]) : null;
}

/** False for a missing, malformed or too-old `X-PLOS-Client` (→ `UPGRADE_REQUIRED`). */
export function isSupportedClient(
  header: string | null,
  minVersionCode: number = MIN_ANDROID_VERSION_CODE,
): boolean {
  const versionCode = parseClientVersion(header);
  return versionCode !== null && versionCode >= minVersionCode;
}
