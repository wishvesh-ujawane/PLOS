import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { AppState } from "react-native";
import type { ApiClient } from "~/lib/api/client";
import { build } from "~/lib/build";
import { useSyncMeta } from "~/lib/sync/provider";
import {
  createUpdateController,
  type UpdateController,
  type UpdateState,
} from "~/lib/updates/controller";
import { apkEffects, removeInstalledUpdates } from "~/lib/updates/installer";

/**
 * The in-app update for the signed-in app (PRD FR-MOB-09). Checks on opening
 * (at most twice a day) and when the app returns to the foreground; the Board
 * notice and Settings → About read from here.
 */
const UpdateContext = createContext<UpdateController | null>(null);

export function UpdateProvider({ api, children }: { api: () => ApiClient; children: ReactNode }) {
  const meta = useSyncMeta();
  const controller = useMemo(
    () =>
      createUpdateController({
        effects: apkEffects(api),
        meta,
        installed: build.versionCode,
        now: () => new Date(),
      }),
    [api, meta],
  );

  useEffect(() => {
    removeInstalledUpdates(build.versionCode);
    void controller.checkIfDue();
    const appState = AppState.addEventListener("change", (next) => {
      if (next === "active") void controller.checkIfDue();
    });
    return () => appState.remove();
  }, [controller]);

  return <UpdateContext.Provider value={controller}>{children}</UpdateContext.Provider>;
}

function useController(): UpdateController {
  const controller = useContext(UpdateContext);
  if (!controller) throw new Error("useUpdate is used outside UpdateProvider.");
  return controller;
}

export function useUpdate(): UpdateState & Omit<UpdateController, "getState" | "subscribe"> {
  const controller = useController();
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getState,
    controller.getState,
  );
  return {
    ...state,
    checkIfDue: controller.checkIfDue,
    checkNow: controller.checkNow,
    later: controller.later,
    update: controller.update,
    cancel: controller.cancel,
  };
}
