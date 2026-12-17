import { describe, expect, it, vi } from "vitest";
import { ApiError, type ApiClient } from "~/lib/api/client";
import { createAuth, type SessionStore } from "./session";

const TOKEN = "plos_ms_made-up-session-token";
const USER = {
  id: "user-1",
  email: "owner@example.test",
  firstName: "Asha",
  lastName: null,
  theme: "DARK" as const,
};
/** The server sends the whole owner record; the app keeps only what it needs. */
const ANSWER = {
  token: TOKEN,
  expiresAt: "2027-01-17T00:00:00.000Z",
  user: { ...USER, timeZone: "Asia/Kolkata", quietStartMin: 1350, secondIncomeTarget: "25000.00" },
};
const CREDENTIALS = { email: "owner@example.test", password: "a-long-test-passphrase" };

function memoryStore(initial: string | null = null) {
  let value = initial;
  const store: SessionStore = {
    read: vi.fn(async () => value),
    write: vi.fn(async (next: string) => {
      value = next;
    }),
    clear: vi.fn(async () => {
      value = null;
    }),
  };
  return { store, saved: () => value };
}

/** An API whose `request` answers with `respond`, checked by the caller's schema like the real one. */
function apiWith(respond: (path: string) => unknown) {
  const request = vi.fn(
    async (path: string, options: { schema: { parse(v: unknown): unknown } }) => {
      const data = respond(path);
      if (data instanceof Error) throw data;
      return { data: options.schema.parse(data), meta: undefined };
    },
  );
  return { api: { request } as unknown as ApiClient, request };
}

function setup(options: { saved?: string | null; respond?: (path: string) => unknown } = {}) {
  const { store, saved } = memoryStore(options.saved ?? null);
  const { api, request } = apiWith(options.respond ?? (() => ANSWER));
  const auth = createAuth({ store, api: () => api });
  return { auth, store, saved, request };
}

describe("opening the app (FR-MOB-03, FR-MOB-07)", () => {
  it("is signed in from the saved session, without a request", async () => {
    const { auth, request } = setup({ saved: JSON.stringify({ token: TOKEN, user: USER }) });
    expect(auth.getState()).toEqual({ status: "loading" });
    await auth.load();
    expect(auth.getState()).toEqual({ status: "signedIn", user: USER });
    expect(await auth.token()).toBe(TOKEN);
    expect(request).not.toHaveBeenCalled();
  });

  it("is signed out with nothing saved, and reads the Keystore once", async () => {
    const { auth, store } = setup();
    await Promise.all([auth.load(), auth.load(), auth.token()]);
    expect(auth.getState()).toEqual({ status: "signedOut", ended: false });
    expect(await auth.token()).toBeNull();
    expect(store.read).toHaveBeenCalledTimes(1);
  });

  it("removes a saved entry it can't read and asks for sign-in", async () => {
    for (const saved of ["not json", JSON.stringify({ token: "web-token", user: USER }), "{}"]) {
      const { auth, store } = setup({ saved });
      await auth.load();
      expect(auth.getState()).toEqual({ status: "signedOut", ended: false });
      expect(store.clear).toHaveBeenCalledTimes(1);
    }
  });

  it("treats a Keystore that can't be read as signed out", async () => {
    const { auth, store } = setup();
    vi.mocked(store.read).mockRejectedValueOnce(new Error("keystore unavailable"));
    await auth.load();
    expect(auth.getState()).toEqual({ status: "signedOut", ended: false });
  });
});

describe("signing in (API §8.4)", () => {
  it("saves the token and the owner's name only, and tells its listeners", async () => {
    const { auth, saved, request } = setup();
    await auth.load();
    const listener = vi.fn();
    auth.subscribe(listener);

    expect(await auth.signIn({ ...CREDENTIALS, email: "  Owner@Example.TEST " })).toEqual({
      ok: true,
    });
    expect(request).toHaveBeenCalledWith(
      "/api/ext/v1/auth/sign-in",
      expect.objectContaining({ method: "POST", body: CREDENTIALS }),
    );
    expect(auth.getState()).toEqual({ status: "signedIn", user: USER });
    expect(JSON.parse(saved() ?? "")).toEqual({ token: TOKEN, user: USER });
    expect(saved()).not.toContain(CREDENTIALS.password);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("shows field errors without asking the server", async () => {
    const { auth, request } = setup();
    await auth.load();
    const result = await auth.signIn({ email: "not-an-email", password: "" });
    expect(result).toEqual({
      ok: false,
      message: null,
      fields: { email: "Enter a valid email address.", password: "Enter your password." },
    });
    expect(request).not.toHaveBeenCalled();
  });

  it("passes on the server's message, or its field errors, and stays signed out", async () => {
    const wrong = setup({
      respond: () => new ApiError("UNAUTHENTICATED", "Email or password is incorrect.", 401),
    });
    await wrong.auth.load();
    expect(await wrong.auth.signIn(CREDENTIALS)).toEqual({
      ok: false,
      message: "Email or password is incorrect.",
      fields: {},
    });
    expect(wrong.auth.getState()).toEqual({ status: "signedOut", ended: false });
    expect(wrong.saved()).toBeNull();

    const invalid = setup({
      respond: () =>
        new ApiError("VALIDATION_FAILED", "Some details need attention.", 422, {
          fields: { email: "Enter a valid email address." },
        }),
    });
    await invalid.auth.load();
    expect(await invalid.auth.signIn(CREDENTIALS)).toEqual({
      ok: false,
      message: null,
      fields: { email: "Enter a valid email address." },
    });
  });

  it("isn't signed in when the session can't be saved on the phone", async () => {
    const { auth, store } = setup();
    await auth.load();
    vi.mocked(store.write).mockRejectedValueOnce(new Error("keystore unavailable"));
    const result = await auth.signIn(CREDENTIALS);
    expect(result).toMatchObject({ ok: false, fields: {} });
    expect(auth.getState()).toEqual({ status: "signedOut", ended: false });
    expect(await auth.token()).toBeNull();
  });

  it("lets a failure that isn't the API's through", async () => {
    const { auth } = setup({ respond: () => new TypeError("a bug") });
    await auth.load();
    await expect(auth.signIn(CREDENTIALS)).rejects.toThrow("a bug");
  });
});

describe("signing out and ended sessions", () => {
  const saved = JSON.stringify({ token: TOKEN, user: USER });

  it("tells the server, then erases the session from the phone", async () => {
    const { auth, request, saved: stored } = setup({ saved, respond: () => null });
    await auth.load();
    await auth.signOut();
    expect(request).toHaveBeenCalledWith(
      "/api/ext/v1/auth/sign-out",
      expect.objectContaining({ method: "POST" }),
    );
    expect(auth.getState()).toEqual({ status: "signedOut", ended: false });
    expect(stored()).toBeNull();
    expect(await auth.token()).toBeNull();
  });

  it("still signs the phone out when the server can't be reached", async () => {
    const { auth, saved: stored } = setup({
      saved,
      respond: () => new ApiError("NETWORK", "You're offline.", 0),
    });
    await auth.load();
    await auth.signOut();
    expect(auth.getState()).toEqual({ status: "signedOut", ended: false });
    expect(stored()).toBeNull();
  });

  it("an ended session erases the token and says why on the sign-in screen", async () => {
    const { auth, saved: stored } = setup({ saved });
    await auth.load();
    const listener = vi.fn();
    const unsubscribe = auth.subscribe(listener);
    auth.sessionEnded();
    expect(auth.getState()).toEqual({ status: "signedOut", ended: true });
    expect(await auth.token()).toBeNull();
    await vi.waitFor(() => expect(stored()).toBeNull());

    // A second 401 from a request already on its way changes nothing.
    auth.sessionEnded();
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });
});
