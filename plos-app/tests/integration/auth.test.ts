import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as forgotRoute } from "@/app/api/auth/forgot/route";
import { POST as resetRoute } from "@/app/api/auth/reset/route";
import { POST as signInRoute } from "@/app/api/auth/sign-in/route";
import { POST as signOutRoute } from "@/app/api/auth/sign-out/route";
import { POST as signUpRoute } from "@/app/api/auth/sign-up/route";
import { POST as tickRoute } from "@/app/api/cron/tick/route";
import { POST as appSignInRoute } from "@/app/api/ext/v1/auth/sign-in/route";
import { POST as appSignOutRoute } from "@/app/api/ext/v1/auth/sign-out/route";
import { POST as plannerRoute } from "@/app/api/ext/v1/ingest/planner/route";
import { POST as passwordRoute } from "@/app/api/me/password/route";
import { GET as meGet, PATCH as mePatch } from "@/app/api/me/route";
import { GET as statusRoute } from "@/app/api/status/route";
import { prisma } from "@/lib/db";
import { sha256Hex } from "@/lib/ids";
import { capturedEmails, clearCapturedEmails } from "@/server/notifications/email";

/**
 * ARCHITECTURE §7.5 authentication checklist, at the route level. Each test
 * uses its own client IP so the per-IP limits only trip where intended.
 */
const ORIGIN = "http://localhost:3000";
const OWNER = { email: "owner@example.test", password: "a-long-test-passphrase" };
const DAY = 24 * 60 * 60 * 1000;

type Handler = (req: NextRequest, ctx?: never) => Promise<NextResponse>;
interface Call {
  status: number;
  json: { ok: boolean; data?: Record<string, unknown> | null; error?: Record<string, unknown> };
  cookie: string | null;
  token: string | undefined;
  headers: Headers;
}

let ipCounter = 0;
let ip = "";

async function call(
  handler: Handler,
  path: string,
  options: {
    method?: string;
    body?: unknown;
    token?: string;
    headers?: Record<string, string>;
  } = {},
): Promise<Call> {
  const method = options.method ?? "POST";
  const headers: Record<string, string> = {
    origin: ORIGIN,
    "x-real-ip": ip,
    "user-agent": "vitest",
    ...(options.body !== undefined ? { "content-type": "application/json" } : {}),
    ...(options.token ? { cookie: `plos_session=${options.token}` } : {}),
    ...options.headers,
  };
  const res = await handler(
    new NextRequest(`${ORIGIN}${path}`, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    }),
  );
  const cookie = res.headers.get("set-cookie");
  const token = /plos_session=([^;]*)/.exec(cookie ?? "")?.[1] || undefined;
  return { status: res.status, json: await res.json(), cookie, token, headers: res.headers };
}

const signUp = (body: Record<string, unknown> = OWNER) =>
  call(signUpRoute as Handler, "/api/auth/sign-up", { body });
const signIn = (body: Record<string, unknown> = OWNER) =>
  call(signInRoute as Handler, "/api/auth/sign-in", { body });
const me = (token?: string, headers?: Record<string, string>) =>
  call(meGet as Handler, "/api/me", { method: "GET", token, headers });

/**
 * A request as the Android app sends it: a bearer session and its version, no
 * Origin header and no cookie. `client: null` leaves the version header out.
 */
async function appCall(
  handler: Handler,
  path: string,
  options: {
    method?: string;
    body?: unknown;
    bearer?: string;
    client?: string | null;
    headers?: Record<string, string>;
  } = {},
): Promise<Call> {
  const client = options.client === undefined ? "android/1" : options.client;
  const res = await handler(
    new NextRequest(`${ORIGIN}${path}`, {
      method: options.method ?? "POST",
      headers: {
        "x-real-ip": ip,
        "user-agent": "PLOS-Android/1.0 (test phone)",
        ...(options.body !== undefined ? { "content-type": "application/json" } : {}),
        ...(options.bearer ? { authorization: `Bearer ${options.bearer}` } : {}),
        ...(client ? { "x-plos-client": client } : {}),
        ...options.headers,
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    }),
  );
  const cookie = res.headers.get("set-cookie");
  return {
    status: res.status,
    json: await res.json(),
    cookie,
    token: undefined,
    headers: res.headers,
  };
}

const appSignIn = (body: Record<string, unknown> = OWNER) =>
  appCall(appSignInRoute as Handler, "/api/ext/v1/auth/sign-in", { body });
const appMe = (bearer: string, client?: string | null) =>
  appCall(meGet as Handler, "/api/me", { method: "GET", bearer, client });

beforeEach(async () => {
  ip = `10.0.0.${++ipCounter}`;
  await prisma.user.deleteMany();
  await prisma.rateLimit.deleteMany();
  clearCapturedEmails();
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.rateLimit.deleteMany();
  await prisma.$disconnect();
});

describe("sign-up (#1–#3)", () => {
  it("#1 creates the owner when there are no users and starts a session", async () => {
    const res = await signUp({ ...OWNER, email: " Owner@Example.TEST ", firstName: "Asha" });
    expect(res.status).toBe(201);
    expect(res.json.data?.redirectTo).toBe("/onboarding");
    // First-run data: default notification preferences (DATABASE §17.2, FR-NOT-01).
    expect(
      await prisma.notificationPref.count({ where: { user: { email: "owner@example.test" } } }),
    ).toBe(14);
    expect((res.json.data?.user as { email: string }).email).toBe("owner@example.test");
    expect(res.json.data?.user).not.toHaveProperty("passwordHash");
    expect(res.token).toBeTruthy();
    expect((await me(res.token)).status).toBe(200);
  });

  it("#2 is forbidden once an owner exists", async () => {
    await signUp();
    const res = await signUp({ ...OWNER, email: "second@example.test" });
    expect(res.status).toBe(403);
    expect(res.json.error?.code).toBe("FORBIDDEN");
    expect(await prisma.user.count()).toBe(1);
  });

  it("#3 lets exactly one of two simultaneous sign-ups succeed", async () => {
    const results = await Promise.all([
      signUp({ ...OWNER, email: "first@example.test" }),
      signUp({ ...OWNER, email: "second@example.test" }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 403]);
    expect(await prisma.user.count()).toBe(1);
  });

  it("#14 rejects short and common passwords with a field error", async () => {
    const short = await signUp({ ...OWNER, password: "short-pass" });
    expect(short.status).toBe(422);
    expect(short.json.error?.fields).toEqual({ password: "Use at least 12 characters." });
    const common = await signUp({ ...OWNER, password: "Password1234" });
    expect((common.json.error?.fields as Record<string, string>).password).toMatch(/too common/);
    expect(await prisma.user.count()).toBe(0);
  });

  it("rejects unknown fields", async () => {
    expect((await signUp({ ...OWNER, role: "admin" })).status).toBe(422);
  });
});

describe("sign-in and sessions (#4–#10, #17, #18, #20)", () => {
  beforeEach(async () => {
    await signUp();
    ip = `10.1.0.${ipCounter}`;
  });

  it("#4 sets an HttpOnly, SameSite=Lax, 30-day cookie and stores only the token hash", async () => {
    const res = await signIn();
    expect(res.status).toBe(200);
    expect(res.cookie).toMatch(/HttpOnly/i);
    expect(res.cookie).toMatch(/SameSite=lax/i);
    expect(res.cookie).toMatch(/Path=\//);
    const expires = new Date(/Expires=([^;]+)/i.exec(res.cookie ?? "")?.[1] ?? 0).getTime();
    expect(Math.round((expires - Date.now()) / DAY)).toBe(30);

    const row = await prisma.session.findUniqueOrThrow({
      where: { tokenHash: sha256Hex(res.token!) },
    });
    expect(row.userAgent).toBe("vitest");
  });

  it("#4 marks the cookie Secure over HTTPS", async () => {
    const res = await call(signInRoute as Handler, "/api/auth/sign-in", {
      body: OWNER,
      headers: { "x-forwarded-proto": "https" },
    });
    expect(res.cookie).toMatch(/Secure/i);
  });

  it("#5 gives the same answer for a wrong password and an unknown email", async () => {
    const t1 = performance.now();
    const wrong = await signIn({ ...OWNER, password: "not-the-password" });
    const t2 = performance.now();
    const unknown = await signIn({ ...OWNER, email: "nobody@example.test" });
    const t3 = performance.now();
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(unknown.json.error?.message).toBe(wrong.json.error?.message);
    expect(wrong.json.error?.message).toBe("Email or password is incorrect.");
    // Both run a bcrypt comparison (cost 12), so neither is near-instant.
    expect(Math.min(t2 - t1, t3 - t2)).toBeGreaterThan(0.4 * Math.max(t2 - t1, t3 - t2));
  });

  it("#6 refuses the 6th attempt after 5 failures, even with the right password", async () => {
    for (let i = 0; i < 5; i++) {
      expect((await signIn({ ...OWNER, password: `wrong-password-${i}` })).status).toBe(401);
    }
    const blocked = await signIn();
    expect(blocked.status).toBe(429);
    expect(blocked.json.error?.code).toBe("RATE_LIMITED");
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("#6 counts concurrent guesses atomically: at most 5 reach the password check", async () => {
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) => signIn({ ...OWNER, password: `guess-number-${i}` })),
    );
    expect(results.filter((r) => r.status === 401).length).toBeLessThanOrEqual(5);
    expect(results.filter((r) => r.status === 429).length).toBeGreaterThanOrEqual(5);
  });

  it("#6 successful sign-ins don't use up the failure budget", async () => {
    for (let i = 0; i < 6; i++) expect((await signIn()).status).toBe(200);
  });

  it("#7 rejects no cookie, a made-up token and an expired session (and removes it)", async () => {
    expect((await me()).status).toBe(401);
    expect((await me("made-up-token")).status).toBe(401);

    const { token } = await signIn();
    await prisma.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    const expired = await me(token);
    expect(expired.status).toBe(401);
    expect(expired.json.error?.code).toBe("UNAUTHENTICATED");
    expect(expired.cookie).toMatch(/plos_session=;/);
    expect(await prisma.session.count({ where: { tokenHash: sha256Hex(token!) } })).toBe(0);
  });

  it("#8 extends a session with under 15 days left and re-issues the cookie", async () => {
    const { token } = await signIn();
    await prisma.session.updateMany({ data: { expiresAt: new Date(Date.now() + 10 * DAY) } });
    const res = await me(token);
    expect(res.status).toBe(200);
    expect(res.cookie).toMatch(new RegExp(`plos_session=${token}`));
    const row = await prisma.session.findUniqueOrThrow({ where: { tokenHash: sha256Hex(token!) } });
    expect(Math.round((row.expiresAt.getTime() - Date.now()) / DAY)).toBe(30);
  });

  it("#8 doesn't touch a session with plenty of time left", async () => {
    const { token } = await signIn();
    expect((await me(token)).cookie).toBeNull();
  });

  it("#9 sign-out deletes the session, clears the cookie, and the token stops working", async () => {
    const { token } = await signIn();
    const out = await call(signOutRoute as Handler, "/api/auth/sign-out", { token });
    expect(out.status).toBe(200);
    expect(out.cookie).toMatch(/plos_session=;.*Max-Age=0/i);
    expect(await prisma.session.count({ where: { tokenHash: sha256Hex(token!) } })).toBe(0);
    expect((await me(token)).status).toBe(401);
  });

  it("#10 keeps other devices signed in when one signs out", async () => {
    const phone = await signIn();
    const laptop = await signIn();
    await call(signOutRoute as Handler, "/api/auth/sign-out", { token: phone.token });
    expect((await me(phone.token)).status).toBe(401);
    expect((await me(laptop.token)).status).toBe(200);
  });

  it("#17 cookie routes ignore bearer tokens", async () => {
    const { token } = await signIn();
    expect((await me(undefined, { authorization: `Bearer ${token}` })).status).toBe(401);
  });

  it("#18 never stores or logs the raw session token", async () => {
    const warn = vi.spyOn(console, "warn");
    const error = vi.spyOn(console, "error");
    const { token } = await signIn();
    await me(token);
    const logged = [...warn.mock.calls, ...error.mock.calls].flat().join("\n");
    expect(logged).not.toContain(token);
    const rows = await prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM sessions
      WHERE token_hash = ${token} OR coalesce(user_agent, '') LIKE ${`%${token}%`}`;
    expect(Number(rows[0]?.n)).toBe(0);
    warn.mockRestore();
    error.mockRestore();
  });

  it("#20 honours same-site callback paths only", async () => {
    expect(
      (await signIn({ ...OWNER, callbackUrl: "/tasks?view=today" })).json.data?.redirectTo,
    ).toBe("/tasks?view=today");
    expect(
      (await signIn({ ...OWNER, callbackUrl: "https://evil.example/x" })).json.data?.redirectTo,
    ).toBe("/board");
    expect((await signIn({ ...OWNER, callbackUrl: "//evil.example" })).json.data?.redirectTo).toBe(
      "/board",
    );
  });
});

describe("password reset and change (#11–#14)", () => {
  const forgot = (email: string) =>
    call(forgotRoute as Handler, "/api/auth/forgot", { body: { email } });
  const reset = (token: string, password: string) =>
    call(resetRoute as Handler, "/api/auth/reset", { body: { token, password } });
  const tokenFromEmail = () =>
    new URL(
      /https?:\/\/\S+/.exec(capturedEmails().at(-1)?.text ?? "")?.[0] ?? "http://x",
    ).searchParams.get("token") ?? "";

  beforeEach(async () => {
    await signUp();
  });

  it("#11 answers the same for known and unknown emails; emails only the owner; stores a hash", async () => {
    const known = await forgot(OWNER.email);
    const unknown = await forgot("nobody@example.test");
    expect(known.status).toBe(200);
    expect(unknown.status).toBe(200);
    expect(unknown.json).toEqual(known.json);
    expect(capturedEmails()).toHaveLength(1);
    expect(capturedEmails()[0]?.to).toBe(OWNER.email);
    const token = tokenFromEmail();
    const row = await prisma.passwordResetToken.findFirstOrThrow();
    expect(row.tokenHash).toBe(sha256Hex(token));
    expect(row.tokenHash).not.toBe(token);
    expect(Math.round((row.expiresAt.getTime() - Date.now()) / 60_000)).toBe(30);
  });

  it("#12 resets the password, ends all sessions, starts a new one; the link works once", async () => {
    const before = await signIn();
    await forgot(OWNER.email);
    const token = tokenFromEmail();

    const res = await reset(token, "a-brand-new-passphrase");
    expect(res.status).toBe(200);
    expect(res.token).toBeTruthy();
    expect((await me(before.token)).status).toBe(401);
    expect((await me(res.token)).status).toBe(200);
    expect((await signIn({ ...OWNER, password: "a-brand-new-passphrase" })).status).toBe(200);

    const again = await reset(token, "another-new-passphrase");
    expect(again.status).toBe(422);
  });

  it("a reset or a password change voids every other reset link already emailed", async () => {
    await forgot(OWNER.email);
    const first = tokenFromEmail();
    await forgot(OWNER.email);
    const second = tokenFromEmail();
    expect((await reset(second, "a-brand-new-passphrase")).status).toBe(200);
    expect((await reset(first, "attacker-passphrase-1")).status).toBe(422);

    await forgot(OWNER.email);
    const pending = tokenFromEmail();
    const session = await signIn({ ...OWNER, password: "a-brand-new-passphrase" });
    const change = await call(passwordRoute as Handler, "/api/me/password", {
      body: { currentPassword: "a-brand-new-passphrase", newPassword: "yet-another-passphrase" },
      token: session.token,
    });
    expect(change.status).toBe(200);
    expect((await reset(pending, "attacker-passphrase-2")).status).toBe(422);
    expect((await signIn({ ...OWNER, password: "yet-another-passphrase" })).status).toBe(200);
  });

  it("#13 rejects expired, used and made-up tokens without changing anything", async () => {
    await forgot(OWNER.email);
    const token = tokenFromEmail();
    await prisma.passwordResetToken.updateMany({
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    for (const candidate of [token, "made-up-token"]) {
      const res = await reset(candidate, "a-brand-new-passphrase");
      expect(res.status).toBe(422);
      expect(res.json.error?.code).toBe("VALIDATION_FAILED");
      expect(res.json.error?.message).toBe("This link has expired. Request a new one.");
    }
    expect((await signIn()).status).toBe(200);
  });

  it("#14 applies the password policy on reset", async () => {
    await forgot(OWNER.email);
    const res = await reset(tokenFromEmail(), "short");
    expect(res.status).toBe(422);
    expect(res.json.error?.fields).toEqual({ password: "Use at least 12 characters." });
  });

  it("limits reset emails to 3 per hour per address", async () => {
    for (let i = 0; i < 3; i++) expect((await forgot(OWNER.email)).status).toBe(200);
    expect((await forgot(OWNER.email)).status).toBe(429);
  });

  it("changes the password and signs out other devices only", async () => {
    const current = await signIn();
    const other = await signIn();
    const change = (body: Record<string, string>) =>
      call(passwordRoute as Handler, "/api/me/password", { body, token: current.token });

    const wrong = await change({
      currentPassword: "not-it-at-all",
      newPassword: "another-passphrase",
    });
    expect(wrong.status).toBe(422);
    expect(wrong.json.error?.fields).toHaveProperty("currentPassword");

    const ok = await change({ currentPassword: OWNER.password, newPassword: "another-passphrase" });
    expect(ok.status).toBe(200);
    expect((await me(current.token)).status).toBe(200);
    expect((await me(other.token)).status).toBe(401);
  });
});

describe("Android app sessions (#21–#27)", () => {
  beforeEach(async () => {
    await signUp();
    ip = `10.3.0.${ipCounter}`;
  });

  const appToken = async () => (await appSignIn()).json.data?.token as string;

  it("#21 returns the token once, stores a MOBILE session by hash only, and sets no cookie", async () => {
    const res = await appSignIn();
    expect(res.status).toBe(200);
    expect(res.cookie).toBeNull();
    const token = res.json.data?.token as string;
    expect(token).toMatch(/^plos_ms_[\w-]{43}$/);
    expect(res.json.data?.user).not.toHaveProperty("passwordHash");
    const expiresAt = new Date(res.json.data?.expiresAt as string).getTime();
    expect(Math.round((expiresAt - Date.now()) / DAY)).toBe(30);

    const row = await prisma.session.findUniqueOrThrow({ where: { tokenHash: sha256Hex(token) } });
    expect(row.kind).toBe("MOBILE");
    expect(row.userAgent).toBe("PLOS-Android/1.0 (test phone)");
    expect(await prisma.session.count({ where: { tokenHash: token } })).toBe(0);

    const read = await appMe(token);
    expect(read.status).toBe(200);
    expect(read.cookie).toBeNull();
    expect((await appSignIn({ ...OWNER, callbackUrl: "/tasks" })).status).toBe(422);
  });

  it("#22 answers like the web for bad credentials and shares its failure limit", async () => {
    const wrong = await appSignIn({ ...OWNER, password: "not-the-password" });
    const unknown = await appSignIn({ ...OWNER, email: "nobody@example.test" });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.json.error?.message).toBe("Email or password is incorrect.");
    expect(unknown.json.error?.message).toBe(wrong.json.error?.message);

    for (let i = 0; i < 2; i++) {
      expect((await appSignIn({ ...OWNER, password: `wrong-password-${i}` })).status).toBe(401);
    }
    for (let i = 0; i < 2; i++) {
      expect((await signIn({ ...OWNER, password: `wrong-password-${i}` })).status).toBe(401);
    }
    expect((await appSignIn()).status).toBe(429);
    expect((await signIn()).status).toBe(429);
  });

  it("#23 a session works only the way its kind arrives", async () => {
    const app = await appToken();
    const web = (await signIn()).token!;

    expect((await me(app)).status).toBe(401);
    expect((await appMe(web)).status).toBe(401);
    expect((await appMe("plos_ms_made-up-token")).status).toBe(401);
    // A web token dressed up with the app prefix is looked up by its hash and isn't found.
    expect((await appMe(`plos_ms_${web}`)).status).toBe(401);

    const both = await call(meGet as Handler, "/api/me", {
      method: "GET",
      token: web,
      headers: { authorization: `Bearer ${app}`, "x-plos-client": "android/1" },
    });
    expect(both.status).toBe(401);

    expect((await appMe(app)).status).toBe(200);
    expect((await me(web)).status).toBe(200);
  });

  it("#24 a bearer change needs no Origin; a cookie change still does", async () => {
    const app = await appToken();
    const changed = await appCall(mePatch as Handler, "/api/me", {
      method: "PATCH",
      bearer: app,
      body: { theme: "DARK" },
    });
    expect(changed.status).toBe(200);
    expect(changed.json.data?.user).toMatchObject({ theme: "DARK" });

    const web = (await signIn()).token!;
    const noOrigin = await appCall(mePatch as Handler, "/api/me", {
      method: "PATCH",
      client: null,
      body: { theme: "LIGHT" },
      headers: { cookie: `plos_session=${web}` },
    });
    expect(noOrigin.status).toBe(403);
    expect((await me(web)).json.data?.user).toMatchObject({ theme: "DARK" });
  });

  it("#25 asks an app with no or a malformed version to update, but still signs it out", async () => {
    const app = await appToken();
    for (const client of [null, "android/abc", "android/0"]) {
      const res = await appMe(app, client);
      expect(res.status).toBe(426);
      expect(res.json.error?.code).toBe("UPGRADE_REQUIRED");
    }
    const out = await appCall(appSignOutRoute as Handler, "/api/ext/v1/auth/sign-out", {
      bearer: app,
      client: null,
    });
    expect(out.status).toBe(200);
  });

  it("#26 sign-out and a password change on the web both end the app's session", async () => {
    const first = await appToken();
    const second = await appToken();
    const out = await appCall(appSignOutRoute as Handler, "/api/ext/v1/auth/sign-out", {
      bearer: first,
    });
    expect(out.status).toBe(200);
    expect(out.cookie).toBeNull();
    expect(await prisma.session.count({ where: { tokenHash: sha256Hex(first) } })).toBe(0);
    expect((await appMe(first)).status).toBe(401);
    expect((await appMe(second)).status).toBe(200);

    const web = (await signIn()).token!;
    const change = await call(passwordRoute as Handler, "/api/me/password", {
      body: { currentPassword: OWNER.password, newPassword: "another-passphrase" },
      token: web,
    });
    expect(change.status).toBe(200);
    expect((await appMe(second)).status).toBe(401);
    expect((await me(web)).status).toBe(200);
  });

  it("stops counting on the Android app once it's signed out (D-28)", async () => {
    const { id: userId } = await prisma.user.findFirstOrThrow();
    const device = (kind: "FCM" | "WEB_PUSH", keys: { p256dh: string; auth: string } | null) =>
      prisma.pushSubscription.create({
        data: { userId, kind, endpoint: `made-up-${kind}`, deviceLabel: "Test", ...keys },
      });
    await device("FCM", null);
    await device("WEB_PUSH", { p256dh: "k", auth: "a" });
    const active = async () =>
      (await prisma.pushSubscription.findMany({ where: { active: true } })).map((d) => d.kind);
    const back = () => prisma.pushSubscription.updateMany({ data: { active: true } });

    const web = (await signIn()).token!;
    await call(signOutRoute as Handler, "/api/auth/sign-out", { token: web });
    expect((await active()).sort()).toEqual(["FCM", "WEB_PUSH"]);

    await appCall(appSignOutRoute as Handler, "/api/ext/v1/auth/sign-out", {
      bearer: await appToken(),
    });
    expect(await active()).toEqual(["WEB_PUSH"]);

    await back();
    await call(passwordRoute as Handler, "/api/me/password", {
      body: { currentPassword: OWNER.password, newPassword: "another-passphrase" },
      token: (await signIn()).token!,
    });
    expect(await active()).toEqual(["WEB_PUSH"]);

    await back();
    await call(forgotRoute as Handler, "/api/auth/forgot", { body: { email: OWNER.email } });
    const link = /https?:\/\/\S+/.exec(capturedEmails().at(-1)?.text ?? "")![0];
    const reset = await call(resetRoute as Handler, "/api/auth/reset", {
      body: { token: new URL(link).searchParams.get("token"), password: "a-brand-new-passphrase" },
    });
    expect(reset.status).toBe(200);
    expect(await active()).toEqual(["WEB_PUSH"]);
  });

  it("#26 the app's sign-out ignores a web cookie", async () => {
    const web = (await signIn()).token!;
    const out = await call(appSignOutRoute as Handler, "/api/ext/v1/auth/sign-out", { token: web });
    expect(out.status).toBe(401);
    expect((await me(web)).status).toBe(200);
  });

  it("#27 access-token and cron routes reject the app's session token", async () => {
    const app = await appToken();
    const planner = await appCall(plannerRoute as Handler, "/api/ext/v1/ingest/planner", {
      bearer: app,
      body: {},
    });
    expect(planner.status).toBe(401);
    const tick = await appCall(tickRoute as Handler, "/api/cron/tick", { bearer: app });
    expect(tick.status).toBe(401);
  });
});

describe("/api/me and /api/status (task 3.6)", () => {
  it("reads and updates settings, rejecting unknown fields", async () => {
    const { token } = await signUp();
    const read = await me(token);
    expect(read.json.data?.user).toMatchObject({
      email: OWNER.email,
      theme: "SYSTEM",
      quietStartMin: 1350,
      quietEndMin: 390,
      timeZone: "Asia/Kolkata",
      secondIncomeTarget: null,
    });

    const patch = (body: unknown) =>
      call(mePatch as Handler, "/api/me", { method: "PATCH", body, token });
    const updated = await patch({ theme: "DARK", secondIncomeTarget: "25000.5", firstName: "  " });
    expect(updated.status).toBe(200);
    expect(updated.json.data?.user).toMatchObject({
      theme: "DARK",
      secondIncomeTarget: "25000.50",
      firstName: null,
    });
    expect((await patch({ email: "new@example.test" })).status).toBe(422);
    expect((await patch({ quietStartMin: 2000 })).status).toBe(422);
  });

  it("reports health without personal or configuration data", async () => {
    const res = await call(statusRoute as Handler, "/api/status", { method: "GET" });
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ ok: true, data: { version: expect.any(String), db: "up" } });
  });
});
