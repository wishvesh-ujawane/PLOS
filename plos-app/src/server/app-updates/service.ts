import "server-only";
import { z } from "zod";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { MIN_ANDROID_VERSION_CODE } from "@/lib/mobile-client";
import type { DownloadLink, LatestRelease } from "@/lib/validations/app-update";

/**
 * Android app updates (ARCHITECTURE §19.8, API §8.4, §10.7). The repository is
 * private, so the app can't read its releases: this module reads them with a
 * read-only token and hands the app a short-lived signed download link. It is
 * the only code that calls GitHub. The APK itself never passes through here.
 */
const REPOSITORY = "wishvesh-ujawane/PLOS";
const API_ROOT = "https://api.github.com";
const TIMEOUT_MS = 5_000;
const NOTES_MAX = 2_000;
const NAME_MAX = 50;
/** GitHub serves release files from hosts under this domain. */
const FILE_HOST_SUFFIX = ".githubusercontent.com";

export type ReleaseChannel = "stage" | "production";

/** A server offers only its own channel's builds (stage server → stage APKs). */
export function releaseChannel(vercelEnv: string | undefined = env.VERCEL_ENV): ReleaseChannel {
  return vercelEnv === "production" ? "production" : "stage";
}

const TAG_PREFIX: Record<ReleaseChannel, string> = {
  stage: "android-stage-v",
  production: "android-v",
};

/** `android-stage-v12` → 12 on the stage channel; `null` for any other tag. */
export function versionCodeOf(tag: string, channel: ReleaseChannel): number | null {
  const prefix = TAG_PREFIX[channel];
  if (!tag.startsWith(prefix)) return null;
  const rest = tag.slice(prefix.length);
  return /^[1-9]\d{0,8}$/.test(rest) ? Number(rest) : null;
}

const assetSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  size: z.number().int(),
  digest: z.string().nullish(),
});
const releaseSchema = z.object({
  tag_name: z.string(),
  name: z.string().nullish(),
  body: z.string().nullish(),
  draft: z.boolean(),
  published_at: z.string().nullish(),
  assets: z.array(assetSchema),
});
const releasesSchema = z.array(releaseSchema);
type GithubRelease = z.infer<typeof releaseSchema>;

export interface AppRelease {
  versionCode: number;
  versionName: string;
  notes: string;
  sizeBytes: number;
  sha256: string;
  publishedAt: string | null;
  assetId: number;
}

/**
 * This channel's published builds, newest first. A release counts only when it
 * has an APK whose SHA-256 GitHub recorded: without it the app couldn't check
 * the download, so it's never offered.
 */
export function appReleases(releases: GithubRelease[], channel: ReleaseChannel): AppRelease[] {
  const found: AppRelease[] = [];
  for (const release of releases) {
    if (release.draft) continue;
    const versionCode = versionCodeOf(release.tag_name, channel);
    const apk = release.assets.find((a) => a.name.toLowerCase().endsWith(".apk"));
    const sha256 = /^sha256:([0-9a-f]{64})$/.exec(apk?.digest ?? "")?.[1];
    if (versionCode === null || !apk || apk.size < 1 || !sha256) continue;
    found.push({
      versionCode,
      versionName: (release.name?.trim() || String(versionCode)).slice(0, NAME_MAX),
      notes: (release.body ?? "").trim().slice(0, NOTES_MAX),
      sizeBytes: apk.size,
      sha256,
      publishedAt: release.published_at ?? null,
      assetId: apk.id,
    });
  }
  return found.sort((a, b) => b.versionCode - a.versionCode);
}

/** Only an `https` link on a GitHub file host is passed on to the app. */
export function isGithubFileUrl(value: string | null): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.endsWith(FILE_HOST_SUFFIX);
  } catch {
    return false;
  }
}

export interface GithubResponse {
  status: number;
  /** The `Location` header of a redirect. */
  location: string | null;
  json: () => Promise<unknown>;
}
/** One GitHub call. `accept` picks JSON or the file; redirects are never followed. */
export type GithubTransport = (path: string, accept: string) => Promise<GithubResponse>;

let testTransport: GithubTransport | null = null;

/** Tests: stands in for GitHub. Without one, tests behave as if GitHub can't be reached. */
export function setGithubTransport(next: GithubTransport | null): void {
  testTransport = next;
}

function transport(): GithubTransport | null {
  if (env.NODE_ENV === "test") return testTransport;
  const token = env.GITHUB_RELEASES_TOKEN;
  if (!token) return null;
  return async (path, accept) => {
    const res = await fetch(`${API_ROOT}${path}`, {
      headers: {
        authorization: `Bearer ${token}`,
        accept,
        "x-github-api-version": "2022-11-28",
        "user-agent": "PLOS",
      },
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return { status: res.status, location: res.headers.get("location"), json: () => res.json() };
  };
}

/** `null` when GitHub can't be reached, refuses the token, or answers something unexpected. */
async function fetchReleases(): Promise<AppRelease[] | null> {
  const call = transport();
  if (!call) return null;
  try {
    const res = await call(
      `/repos/${REPOSITORY}/releases?per_page=30`,
      "application/vnd.github+json",
    );
    if (res.status !== 200) {
      // 401/403: the read-only token is missing a permission or has expired (RUNBOOK §8.3).
      logger.warn("app_update_check_failed", { feature: "app_updates", status: res.status });
      return null;
    }
    const parsed = releasesSchema.safeParse(await res.json());
    if (!parsed.success) {
      logger.warn("app_update_check_failed", {
        feature: "app_updates",
        outcome: "unexpected_shape",
      });
      return null;
    }
    return appReleases(parsed.data, releaseChannel());
  } catch (err) {
    logger.warn("app_update_check_failed", {
      feature: "app_updates",
      outcome: err instanceof Error ? err.name : typeof err,
    });
    return null;
  }
}

/** The newest build of this server's channel, or `UNKNOWN` when it can't be found out. */
export async function latestRelease(): Promise<LatestRelease> {
  const minSupportedVersionCode = MIN_ANDROID_VERSION_CODE;
  const newest = (await fetchReleases())?.[0];
  if (!newest) return { status: "UNKNOWN", minSupportedVersionCode };
  return {
    status: "OK",
    versionCode: newest.versionCode,
    versionName: newest.versionName,
    notes: newest.notes,
    sizeBytes: newest.sizeBytes,
    sha256: newest.sha256,
    publishedAt: newest.publishedAt,
    minSupportedVersionCode,
  };
}

/** GitHub's short-lived signed link to one build's APK. */
export async function downloadLink(versionCode: number): Promise<DownloadLink> {
  const releases = await fetchReleases();
  if (!releases) throw new AppError("UPDATE_UNAVAILABLE");
  const release = releases.find((r) => r.versionCode === versionCode);
  if (!release) throw new AppError("NOT_FOUND", "This version isn't available any more.");

  const call = transport();
  if (!call) throw new AppError("UPDATE_UNAVAILABLE");
  let res: GithubResponse;
  try {
    res = await call(
      `/repos/${REPOSITORY}/releases/assets/${release.assetId}`,
      "application/octet-stream",
    );
  } catch (err) {
    throw new AppError("UPDATE_UNAVAILABLE", undefined, { cause: err });
  }
  // GitHub may also answer 200 with the file itself; there's no link to pass on then.
  if (res.status !== 302 || !isGithubFileUrl(res.location)) {
    logger.warn("app_update_link_failed", { feature: "app_updates", status: res.status });
    throw new AppError("UPDATE_UNAVAILABLE");
  }
  return { url: res.location };
}
