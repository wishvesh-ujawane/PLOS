import type { ExpoConfig } from "expo/config";

/**
 * Build configuration (ARCHITECTURE §19.4, §19.9). The API address and the
 * version code come from the build environment (`mobile.yml`), never from
 * source. This is the stage app: it has its own application id, so a later
 * production app can be installed beside it.
 */
const versionCode = Number(process.env.ANDROID_VERSION_CODE ?? "1");
const applicationId = "in.wishveshujawane.plos.stage";
// Firebase, for what only the server sends (RUNBOOK §8.4). Without it the phone's own reminders still work.
const googleServicesFile = process.env.GOOGLE_SERVICES_FILE;

const config: ExpoConfig = {
  name: "PLOS Stage",
  slug: "plos",
  scheme: "plos",
  // Every build has its own name, shown in Settings → About and on its release.
  version: `0.1.${versionCode}`,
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
    // Share text, a link or a CSV file into PLOS (DESIGN §17.7). Android only.
    ["expo-share-intent", { androidIntentFilters: ["text/*"], disableIOS: true }],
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

export default config;
