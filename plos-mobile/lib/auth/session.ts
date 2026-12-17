import { z } from "zod";
import {
  mobileSessionSchema,
  mobileSignInSchema,
  type MobileSession,
} from "@/lib/validations/auth";
import { ApiError, type ApiClient } from "~/lib/api/client";

/**
 * The app's sign-in state (PRD FR-MOB-07, ARCHITECTURE §7.1a). Pure: storage
 * and the API are passed in, so this is tested in Node. The session token and
 * the owner's name are kept together in the Keystore, which lets the app open
 * signed in without a connection.
 */
export type SessionUser = MobileSession["user"];

export type AuthState =
  | { status: "loading" }
  /** `ended`: the server stopped accepting the session (expired, or the password changed). */
  | { status: "signedOut"; ended: boolean }
  | { status: "signedIn"; user: SessionUser };

export type SignInFields = Partial<Record<"email" | "password", string>>;
export type SignInResult =
  { ok: true } | { ok: false; message: string | null; fields: SignInFields };

/** Where the session is kept on the phone. The app's implementation is the Keystore. */
export interface SessionStore {
  read(): Promise<string | null>;
  write(value: string): Promise<void>;
  clear(): Promise<void>;
}

export interface Auth {
  getState(): AuthState;
  subscribe(listener: () => void): () => void;
  /** Reads the saved session once; later calls return the same result. */
  load(): Promise<void>;
  /** The session token for API requests, or `null` when signed out. */
  token(): Promise<string | null>;
  signIn(input: { email: string; password: string }): Promise<SignInResult>;
  signOut(): Promise<void>;
  /** The server answered 401 to a request that carried the session. */
  sessionEnded(): void;
}

const storedSchema = z.object({
  token: mobileSessionSchema.shape.token,
  user: mobileSessionSchema.shape.user,
});
type Stored = z.infer<typeof storedSchema>;

const STORAGE_FAILED = "Your sign-in couldn't be saved on this phone. Try again.";

function fieldErrors(error: z.ZodError): SignInFields {
  const fields: SignInFields = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if ((key === "email" || key === "password") && !fields[key]) fields[key] = issue.message;
  }
  return fields;
}

export function createAuth(deps: { store: SessionStore; api: () => ApiClient }): Auth {
  let state: AuthState = { status: "loading" };
  let session: Stored | null = null;
  let loading: Promise<void> | null = null;
  const listeners = new Set<() => void>();

  function set(next: AuthState, stored: Stored | null) {
    state = next;
    session = stored;
    for (const listener of listeners) listener();
  }

  async function readSaved(): Promise<void> {
    // A Keystore that can't be read is the same as no saved session: sign in again.
    const raw = await deps.store.read().catch(() => null);
    let parsed: Stored | null = null;
    if (raw) {
      try {
        const result = storedSchema.safeParse(JSON.parse(raw));
        parsed = result.success ? result.data : null;
      } catch {
        // Not JSON: written by nothing this app knows. Treated as signed out below.
        parsed = null;
      }
      // An unreadable entry is removed, so the next start doesn't trip on it again.
      if (!parsed) await deps.store.clear().catch(() => undefined);
    }
    // A sign-in that finished while this was reading wins.
    if (state.status !== "loading") return;
    if (parsed) set({ status: "signedIn", user: parsed.user }, parsed);
    else set({ status: "signedOut", ended: false }, null);
  }

  const auth: Auth = {
    getState: () => state,

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    load() {
      loading ??= readSaved();
      return loading;
    },

    async token() {
      await auth.load();
      return session?.token ?? null;
    },

    async signIn(input) {
      const parsed = mobileSignInSchema.safeParse(input);
      if (!parsed.success) return { ok: false, message: null, fields: fieldErrors(parsed.error) };

      let answer: MobileSession;
      try {
        const result = await deps.api().request("/api/ext/v1/auth/sign-in", {
          method: "POST",
          body: parsed.data,
          schema: mobileSessionSchema,
        });
        answer = result.data;
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        const fields: SignInFields = {};
        if (error.fields?.email) fields.email = error.fields.email;
        if (error.fields?.password) fields.password = error.fields.password;
        const hasFields = Object.keys(fields).length > 0;
        return { ok: false, message: hasFields ? null : error.message, fields };
      }

      const stored: Stored = { token: answer.token, user: answer.user };
      try {
        await deps.store.write(JSON.stringify(stored));
      } catch {
        // Without the Keystore the app would be signed out again on its next start.
        return { ok: false, message: STORAGE_FAILED, fields: {} };
      }
      set({ status: "signedIn", user: stored.user }, stored);
      return { ok: true };
    },

    async signOut() {
      if (!session) return;
      try {
        await deps.api().request("/api/ext/v1/auth/sign-out", { method: "POST", schema: z.null() });
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        // Offline, or the session was already gone. The phone is signed out either
        // way; a session the server still holds expires, or ends with a password change.
      }
      await deps.store.clear();
      set({ status: "signedOut", ended: false }, null);
    },

    sessionEnded() {
      if (state.status !== "signedIn") return;
      set({ status: "signedOut", ended: true }, null);
      // The state already says signed out; a failed erase is retried by the next sign-in's write.
      void deps.store.clear().catch(() => undefined);
    },
  };
  return auth;
}
