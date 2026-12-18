import * as BackgroundTask from "expo-background-task";
import { randomUUID } from "expo-crypto";
import * as Network from "expo-network";
import * as TaskManager from "expo-task-manager";
import { AppState } from "react-native";
import { build } from "~/lib/build";
import { rebuildReminders } from "~/lib/notifications/phone";
import { refreshWidget } from "~/lib/widget/refresh";
import { services } from "~/lib/services";
import { appDatabase } from "~/lib/store/open";
import { createUpdateController } from "~/lib/updates/controller";
import { apkEffects } from "~/lib/updates/installer";
import { runBackgroundWork } from "./background";
import { isOnline } from "./network";

/**
 * The background task (ARCHITECTURE §19.2): Android's WorkManager runs it
 * about every 15 minutes at best. Defined when the bundle loads (`index.ts`),
 * because Android may start the app's JavaScript just to run it.
 */
const TASK = "plos-background-sync";
/** Minutes; Android treats it as a minimum and decides the rest. */
const EVERY_MINUTES = 15;

TaskManager.defineTask(TASK, async () => {
  const s = services;
  if (!s) return BackgroundTask.BackgroundTaskResult.Success;
  try {
    await runBackgroundWork({
      signedInAs: async () => {
        await s.auth.load();
        const state = s.auth.getState();
        return state.status === "signedIn" ? state.user.id : null;
      },
      appActive: () => AppState.currentState === "active",
      online: async () => isOnline(await Network.getNetworkStateAsync()),
      openDb: appDatabase,
      api: () => s.api,
      now: () => new Date(),
      uuid: randomUUID,
      rebuildReminders: () => rebuildReminders(s.api),
      refreshWidget: () => refreshWidget(s.api),
      checkForUpdate: (meta) =>
        createUpdateController({
          effects: apkEffects(() => s.api),
          meta,
          installed: build.versionCode,
          now: () => new Date(),
        }).checkIfDue(),
    });
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    // Nothing is lost: waiting changes stay queued for the next run or the next opening.
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

/** Called once signed in; registering again is harmless. */
export function registerBackgroundWork(): Promise<void> {
  return BackgroundTask.registerTaskAsync(TASK, { minimumInterval: EVERY_MINUTES });
}
