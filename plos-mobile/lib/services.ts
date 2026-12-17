import { createApiClient, type ApiClient } from "~/lib/api/client";
import { keystoreSessionStore } from "~/lib/auth/keystore";
import { createAuth, type Auth } from "~/lib/auth/session";
import { build } from "~/lib/build";

/** The app's long-lived parts, made once and wired to each other. */
export interface Services {
  api: ApiClient;
  auth: Auth;
}

function createServices(): Services | null {
  try {
    const auth: Auth = createAuth({ store: keystoreSessionStore, api: () => api });
    const api = createApiClient({
      baseUrl: build.apiUrl,
      versionCode: build.versionCode,
      getToken: () => auth.token(),
      fetch,
      onSessionEnded: () => auth.sessionEnded(),
    });
    return { api, auth };
  } catch {
    // The build has no usable https API address (app.config.ts). The root layout
    // shows that instead of the app; `mobile.yml` refuses to build such an APK.
    return null;
  }
}

export const services: Services | null = createServices();
