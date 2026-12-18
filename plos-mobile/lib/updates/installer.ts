import { Directory, File, Paths } from "expo-file-system";
import * as IntentLauncher from "expo-intent-launcher";
import { Linking } from "react-native";
import { downloadLinkSchema, latestReleaseSchema } from "@/lib/validations/app-update";
import type { ApiClient } from "~/lib/api/client";
import type { UpdateEffects } from "./controller";

/**
 * The native side of the in-app update (ARCHITECTURE §19.8). The APK comes
 * straight from GitHub's short-lived link, never through PLOS, is checked
 * natively against its SHA-256, and is handed to Android's installer, which
 * accepts it only if it's signed with the same key.
 */
const APK_TYPE = "application/vnd.android.package-archive";
/** Intent.FLAG_GRANT_READ_URI_PERMISSION: lets the installer read the file. */
const GRANT_READ = 0x00000001;
const FILE_PREFIX = "plos-update-";
const RELEASES = "https://github.com/wishvesh-ujawane/PLOS/releases";

const apkFor = (versionCode: number) => new File(Paths.cache, `${FILE_PREFIX}${versionCode}.apk`);

export function apkEffects(api: () => ApiClient): UpdateEffects<File> {
  return {
    async latest() {
      return (
        await api().request("/api/ext/v1/app/android/latest", { schema: latestReleaseSchema })
      ).data;
    },

    async download(versionCode, onProgress, signal) {
      const { data } = await api().request(
        `/api/ext/v1/app/android/download?versionCode=${versionCode}`,
        { schema: downloadLinkSchema },
      );
      const target = apkFor(versionCode);
      if (target.exists) target.delete();
      // No headers: the link is already signed, and the session token never goes to GitHub.
      return File.downloadFileAsync(data.url, target, {
        idempotent: true,
        signal,
        onProgress: ({ bytesWritten, totalBytes }) =>
          onProgress(totalBytes > 0 ? Math.min(1, bytesWritten / totalBytes) : null),
      });
    },

    sha256: (file) => file.digest("SHA-256"),

    remove(file) {
      if (file.exists) file.delete();
    },

    async install(file) {
      await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
        data: file.contentUri,
        type: APK_TYPE,
        flags: GRANT_READ,
      });
    },
  };
}

/** Deletes downloaded updates that are now installed (or older), e.g. after an update. */
export function removeInstalledUpdates(installed: number): void {
  try {
    for (const entry of new Directory(Paths.cache).list()) {
      const match = /^plos-update-(\d+)\.apk$/.exec(entry.name);
      if (entry instanceof File && match && Number(match[1]) <= installed) entry.delete();
    }
  } catch {
    // A leftover file only takes space; the next start tries again.
  }
}

/** Android's "Install unknown apps" switch for this app (DESIGN §17.5). */
export async function openInstallPermission(applicationId: string): Promise<void> {
  await IntentLauncher.startActivityAsync(
    IntentLauncher.ActivityAction.MANAGE_UNKNOWN_APP_SOURCES,
    {
      data: `package:${applicationId}`,
    },
  );
}

/** The release in the browser, for a by-hand download (RUNBOOK §8.6). */
export async function openReleasePage(tag: string | null): Promise<void> {
  await Linking.openURL(tag ? `${RELEASES}/tag/${tag}` : RELEASES);
}
