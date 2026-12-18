import { useSyncExternalStore } from "react";
import type { Auth, AuthState, SignInResult } from "~/lib/auth/session";
import { services } from "~/lib/services";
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
  await requireAuth().signOut();
  await eraseSavedData();
}
