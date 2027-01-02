import { fetch as expoFetch } from "expo/fetch";
import { createApiClient, type ApiClient } from "~/lib/api/client";
import { keystoreSessionStore } from "~/lib/auth/keystore";
import { createAuth, type Auth } from "~/lib/auth/session";
import { build } from "~/lib/build";
import { cancelReminders } from "~/lib/notifications/phone";
import { removeAllCopies } from "~/lib/store/temp-files";
import { createUpgradeRequired, type UpgradeRequired } from "~/lib/updates/required";
import { clearWidget } from "~/lib/widget/refresh";

/** The app's long-lived parts, made once and wired to each other. */
export interface Services {
  api: ApiClient;
  auth: Auth;
  upgradeRequired: UpgradeRequired;
}

function createServices(): Services | null {
  try {
    const upgradeRequired = createUpgradeRequired();
    const auth: Auth = createAuth({ store: keystoreSessionStore, api: () => api });
    const api = createApiClient({
      baseUrl: build.apiUrl,
      versionCode: build.versionCode,
      getToken: () => auth.token(),
      fetch,
      // Expo's fetch reads a response as it arrives; React Native's own can't (chat replies).
      streamFetch: expoFetch,
      onSessionEnded: () => auth.sessionEnded(),
      onUpgradeRequired: () => upgradeRequired.set(),
    });
    // Signed out here, or ended by the server (a password change, a lost phone): the
    // home screen and the reminders show nothing of the account any more (FR-MOB-07).
    let signedIn = false;
    auth.subscribe(() => {
      const { status } = auth.getState();
      if (status === "signedIn") signedIn = true;
      if (status !== "signedOut") return;
      // Only after a sign-in: a share still waiting for one keeps its copy.
      if (signedIn) removeAllCopies();
      signedIn = false;
      clearWidget();
      void cancelReminders().catch(() => undefined);
    });
    return { api, auth, upgradeRequired };
  } catch {
    // The build has no usable https API address (app.config.ts). The root layout
    // shows that instead of the app; `mobile.yml` refuses to build such an APK.
    return null;
  }
}

export const services: Services | null = createServices();
