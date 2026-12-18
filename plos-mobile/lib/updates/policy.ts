import type { LatestRelease } from "@/lib/validations/app-update";

/**
 * When to check for an update and what to offer (PRD FR-MOB-09, ARCHITECTURE
 * §19.8, DESIGN §17.5). Pure.
 */

/** Opening the app checks at most twice a day; "Check for updates" always checks. */
export const CHECK_EVERY_MS = 12 * 60 * 60 * 1000;

export function shouldCheck(lastCheckedAt: string | null, now: Date): boolean {
  if (!lastCheckedAt) return true;
  const last = new Date(lastCheckedAt).getTime();
  return Number.isNaN(last) || now.getTime() - last >= CHECK_EVERY_MS;
}

export type AvailableRelease = Extract<LatestRelease, { status: "OK" }>;

export type UpdateOffer =
  | { kind: "none" }
  /** A newer build exists; the Board shows it until the owner picks Later. */
  | { kind: "available"; release: AvailableRelease }
  /** This build is older than the server accepts; `release` is null if it couldn't be found. */
  | { kind: "required"; release: AvailableRelease | null };

export function offerFor(
  latest: LatestRelease,
  installed: number,
  /** The version the owner said "Later" to; hides that one, not newer ones. */
  dismissed: number | null,
): UpdateOffer {
  const release = latest.status === "OK" && latest.versionCode > installed ? latest : null;
  if (installed < latest.minSupportedVersionCode) return { kind: "required", release };
  if (!release || (dismissed !== null && dismissed >= release.versionCode)) return { kind: "none" };
  return { kind: "available", release };
}

/** The download's SHA-256 must equal the one GitHub recorded (API §10.7). */
export function sameChecksum(actual: string, expected: string): boolean {
  return actual.trim().toLowerCase() === expected.trim().toLowerCase();
}
