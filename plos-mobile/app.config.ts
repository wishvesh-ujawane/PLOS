import type { ExpoConfig } from "expo/config";
import { AndroidConfig, withDangerousMod, type ConfigPlugin } from "expo/config-plugins";
import fs from "node:fs";
import path from "node:path";
// With its extension: Expo compiles only this file, and Node loads the other as it is.
import { withShareTakenOnce } from "./plugins/take-share-once.mts";

/**
 * Build configuration (ARCHITECTURE §19.4, §19.9). The API address and the
 * version code come from the build environment (`mobile.yml`), never from
 * source. This is the stage app: it has its own application id, so a later
 * production app can be installed beside it.
 */
const versionCode = Number(process.env.ANDROID_VERSION_CODE ?? "1");
const applicationId = "in.wishveshujawane.plos.stage";

/**
 * `in` is a Kotlin keyword, so the package line of a Kotlin file must write it as
 * `` `in` ``. Expo's own files do; expo-widgets writes its widget provider with the
 * bare id, which doesn't compile. This rewrites that line with Expo's escaping.
 * Applied to the exported config, whose changes run after the `plugins` list's, so
 * after expo-widgets has written the file.
 */
const withKotlinSafeWidgetPackage: ConfigPlugin = (base) =>
  withDangerousMod(base, [
    "android",
    (mod) => {
      const dir = path.join(
        mod.modRequest.platformProjectRoot,
        "app/src/main/java",
        ...applicationId.split("."),
      );
      const bare = `package ${applicationId}\n`;
      const safe = `package ${AndroidConfig.Package.kotlinSanitized(applicationId)}\n`;
      for (const name of fs.readdirSync(dir).filter((f) => f.endsWith("WidgetProvider.kt"))) {
        const file = path.join(dir, name);
        const source = fs.readFileSync(file, "utf8");
        if (source.startsWith(bare)) fs.writeFileSync(file, safe + source.slice(bare.length));
      }
      return Promise.resolve(mod);
    },
  ]);

// Firebase, for what only the server sends (RUNBOOK §8.4). Without it the phone's own reminders still work.
const googleServicesFile = process.env.GOOGLE_SERVICES_FILE;

const config: ExpoConfig = {
  name: "PLOS Stage",
  slug: "plos",
  scheme: "plos",
  // Every build has its own name, shown in Settings → About and on its release.
  version: `0.1.${versionCode}`,
  // Phones only. The app targets Android 16 (React Native 0.88: targetSdk 36), which ignores
  // this on screens from 600 dp, so tablets on it turn. The activity handles the turn itself
  // (Expo's `configChanges`), so nothing typed or open is lost.
  orientation: "portrait",
  // The app follows the owner's PLOS theme (dark by default, DESIGN DD1), not the phone's.
  userInterfaceStyle: "dark",
  icon: "./assets/icon.png",
  android: {
    package: applicationId,
    versionCode,
    // The in-app update hands the downloaded APK to Android's installer (ARCHITECTURE §19.8).
    permissions: ["android.permission.REQUEST_INSTALL_PACKAGES"],
    ...(googleServicesFile ? { googleServicesFile } : {}),
    adaptiveIcon: {
      backgroundColor: "#E6F4FE",
      foregroundImage: "./assets/android-icon-foreground.png",
      backgroundImage: "./assets/android-icon-background.png",
      monochromeImage: "./assets/android-icon-monochrome.png",
    },
  },
  plugins: [
    "expo-router",
    "expo-secure-store",
    // Sends waiting changes and checks for updates in the background (ARCHITECTURE §19.2).
    "expo-background-task",
    // The local database is encrypted (PRD FR-MOB-13, ARCHITECTURE §19.5).
    ["expo-sqlite", { useSQLCipher: true }],
    // Reminders set on the phone and the server's FCM messages (ARCHITECTURE §19.6).
    [
      "expo-notifications",
      { icon: "./assets/android-icon-monochrome.png", defaultChannel: "reminders" },
    ],
    // Share text, links, CSV files, pictures and PDFs into PLOS (DESIGN §17.7). Android only.
    [
      "expo-share-intent",
      {
        // One file (ACTION_SEND) and several (ACTION_SEND_MULTIPLE) are separate filters.
        androidIntentFilters: [
          "text/*",
          "image/jpeg",
          "image/png",
          "image/webp",
          "application/pdf",
        ],
        androidMultiIntentFilters: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
        disableIOS: true,
      },
    ],
    // The home-screen widget (DESIGN §17.8), built from Expo UI's Compose components.
    [
      "expo-widgets",
      {
        enableAndroid: true,
        // Only iOS uses an app group; set so it isn't derived from an iOS id this app doesn't have.
        groupIdentifier: `group.${applicationId}`,
        widgets: [
          {
            name: "TodayWidget",
            displayName: "PLOS today",
            description: "Your One Thing and the block now and next.",
            android: {
              targetCellWidth: 4,
              targetCellHeight: 2,
              resizeMode: "horizontal",
              initialLayout: "./lib/widget/TodayWidget.tsx",
            },
          },
        ],
      },
    ],
  ],
  experiments: { typedRoutes: true },
  extra: {
    apiUrl: process.env.MOBILE_API_URL ?? "",
    channel: "stage",
    versionCode,
    applicationId,
  },
};

export default withShareTakenOnce(withKotlinSafeWidgetPackage(config));
