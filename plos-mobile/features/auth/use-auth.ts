import { useSyncExternalStore } from "react";
import type { Auth, AuthState, SignInResult } from "~/lib/auth/session";
import { cancelReminders, forgetPushDevice } from "~/lib/notifications/phone";
import { services } from "~/lib/services";
import { keyValue } from "~/lib/store/database";
import { appDatabase } from "~/lib/store/open";
import { clearWidget } from "~/lib/widget/refresh";
import { eraseSavedData } from "~/lib/sync/provider";

function requireAuth(): Auth {
  // The root layout renders nothing that calls this when the build has no API address.
  if (!services) throw new Error("This build has no API address.");
  return services.auth;
}

/** The sign-in state, re-rendering when it changes. */
export function useAuthState(): AuthState {
  const auth = requireAuth();
  return useSyncExternalStore(auth.subscribe, auth.getState, auth.getState);
}

export function signIn(input: { email: string; password: string }): Promise<SignInResult> {
  return requireAuth().signIn(input);
}

/** Signs out and erases everything this phone saved for the account (FR-MOB-07). */
export async function signOut(): Promise<void> {
  const s = services;
  // Before the session ends: the server then stops pushing to this phone, and no reminder is left behind.
  if (s) {
    await cancelReminders().catch(() => undefined);
    clearWidget();
    await forgetPushDevice(s.api, keyValue(await appDatabase(), "meta")).catch(() => undefined);
  }
  await requireAuth().signOut();
  await eraseSavedData();
}
