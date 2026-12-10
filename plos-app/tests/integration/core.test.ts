import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as signUpRoute } from "@/app/api/auth/sign-up/route";
import { PATCH as pillarPatch } from "@/app/api/pillars/[id]/route";
import { POST as reorderRoute } from "@/app/api/pillars/reorder/route";
import { GET as pillarsGet } from "@/app/api/pillars/route";
import { POST as revokeRoute } from "@/app/api/tokens/[id]/revoke/route";
import { GET as tokensGet, POST as tokensPost } from "@/app/api/tokens/route";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { requireToken } from "@/server/auth/tokens";

/** IMPLEMENTATION-PLAN 5.1 (pillars) and 5.6 (personal access tokens). */
const ORIGIN = "http://localhost:3000";
const PLANNER = "https://finance.example.test";
type Handler = (
  req: NextRequest,
  ctx?: { params: Promise<Record<string, string>> },
) => Promise<NextResponse>;

interface PillarJson {
  id: string;
  key: string;
  name: string;
  nowText: string | null;
  statusUpdatedAt: string | null;
  updatedAt: string;
}
interface TokenJson {
  id: string;
  revokedAt: string | null;
}

let ip = 0;
async function call<T = unknown>(
  handler: Handler,
  path: string,
  opts: { method?: string; body?: unknown; token?: string; params?: Record<string, string> } = {},
) {
  const res = await handler(
    new NextRequest(`${ORIGIN}${path}`, {
      method: opts.method ?? "POST",
      headers: {
        origin: ORIGIN,
        "x-real-ip": `10.9.0.${++ip}`,
        ...(opts.body !== undefined ? { "content-type": "application/json" } : {}),
        ...(opts.token ? { cookie: `plos_session=${opts.token}` } : {}),
      },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    }),
    opts.params ? { params: Promise.resolve(opts.params) } : undefined,
  );
  const cookie = res.headers.get("set-cookie") ?? "";
  return {
    status: res.status,
    json: (await res.json()) as { ok: boolean; data: T; error?: { code: string } },
    token: /plos_session=([^;]*)/.exec(cookie)?.[1],
  };
}

async function owner(): Promise<string> {
  const res = await call(signUpRoute as Handler, "/api/auth/sign-up", {
    body: { email: "pillars@example.test", password: "a-long-test-passphrase" },
  });
  expect(res.status).toBe(201);
  return res.token!;
}

beforeEach(async () => {
  await prisma.user.deleteMany();
  await prisma.rateLimit.deleteMany();
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("pillars (5.1)", () => {
  it("sign-up creates exactly the 8 default pillars in order", async () => {
    const token = await owner();
    const res = await call<PillarJson[]>(pillarsGet as Handler, "/api/pillars", {
      method: "GET",
      token,
    });
    expect(res.status).toBe(200);
    expect(res.json.data.map((p) => p.key)).toEqual([
      "HEALTH",
      "FINANCE",
      "CAREER",
      "BUSINESS",
      "RELATIONSHIPS",
      "LEARNING",
      "MIND",
      "HOME",
    ]);
    expect(res.json.data[0]).not.toHaveProperty("userId");
    expect(await prisma.pillar.count()).toBe(8);
  });

  it("renames and autosaves status text; a stale expectedUpdatedAt conflicts", async () => {
    const token = await owner();
    const [health] = (
      await call<PillarJson[]>(pillarsGet as Handler, "/api/pillars", { method: "GET", token })
    ).json.data;
    if (!health) throw new Error("no pillars");
    const patch = (body: unknown) =>
      call<PillarJson>(pillarPatch as Handler, `/api/pillars/${health.id}`, {
        method: "PATCH",
        body,
        token,
        params: { id: health.id },
      });

    const renamed = await patch({
      name: "Body",
      nowText: "Walking 6k steps",
      expectedUpdatedAt: health.updatedAt,
    });
    expect(renamed.status).toBe(200);
    expect(renamed.json.data).toMatchObject({
      name: "Body",
      nowText: "Walking 6k steps",
      key: "HEALTH",
    });
    expect(renamed.json.data.statusUpdatedAt).not.toBeNull();

    const stale = await patch({ nextText: "x", expectedUpdatedAt: health.updatedAt });
    expect(stale.status).toBe(409);
    expect((await patch({ icon: "Not An Icon" })).status).toBe(422);
    expect((await patch({ key: "MIND" })).status).toBe(422);
  });

  it("another user's pillar id is NOT_FOUND", async () => {
    const token = await owner();
    const stranger = await prisma.user.create({
      data: { email: "s@example.test", passwordHash: "x" },
    });
    const theirs = await prisma.pillar.create({
      data: { userId: stranger.id, key: "HOME", name: "Home", icon: "house", sortOrder: 0 },
    });
    const res = await call(pillarPatch as Handler, `/api/pillars/${theirs.id}`, {
      method: "PATCH",
      body: { name: "Mine now" },
      token,
      params: { id: theirs.id },
    });
    expect(res.status).toBe(404);
    expect((await prisma.pillar.findUniqueOrThrow({ where: { id: theirs.id } })).name).toBe("Home");
  });

  it("reorders only with exactly the owner's 8 ids", async () => {
    const token = await owner();
    const ids = (
      await call<PillarJson[]>(pillarsGet as Handler, "/api/pillars", { method: "GET", token })
    ).json.data.map((p) => p.id);
    const reversed = [...ids].reverse();
    const ok = await call<PillarJson[]>(reorderRoute as Handler, "/api/pillars/reorder", {
      body: { ids: reversed },
      token,
    });
    expect(ok.status).toBe(200);
    expect(ok.json.data.map((p: { id: string }) => p.id)).toEqual(reversed);
    const dup = await call(reorderRoute as Handler, "/api/pillars/reorder", {
      body: { ids: [...ids.slice(0, 7), ids[0]] },
      token,
    });
    expect(dup.status).toBe(422);
  });
});

describe("personal access tokens (5.6)", () => {
  const create = (
    token: string,
    body: unknown = { name: "Planner", scopes: ["IMPORT_PLANNER"], allowedOrigin: PLANNER },
  ) =>
    call<{ token: TokenJson; secret: string }>(tokensPost as Handler, "/api/tokens", {
      body,
      token,
    });
  const bearer = (secret: string, origin = PLANNER) =>
    new Request(`${ORIGIN}/api/ext/v1/ingest/planner`, {
      method: "POST",
      headers: { authorization: `Bearer ${secret}`, origin },
    });
  const errorOf = (p: Promise<unknown>) =>
    p.then(
      () => null,
      (e: unknown) => e as AppError,
    );

  it("shows the secret once and stores only its HMAC", async () => {
    const warn = vi.spyOn(console, "warn");
    const error = vi.spyOn(console, "error");
    const token = await owner();
    const res = await create(token);
    expect(res.status).toBe(201);
    const secret = res.json.data.secret;
    expect(secret).toMatch(/^plos_pat_[a-z0-9]+_.{40,}$/);

    const listed = await call<TokenJson[]>(tokensGet as Handler, "/api/tokens", {
      method: "GET",
      token,
    });
    expect(JSON.stringify(listed.json)).not.toContain(secret.split("_").slice(3).join("_"));
    expect(listed.json.data[0]).not.toHaveProperty("secretHash");

    const row = await prisma.apiToken.findFirstOrThrow();
    expect(row.secretHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.secretHash).not.toContain(secret);
    const logged = [...warn.mock.calls, ...error.mock.calls].flat().join("\n");
    expect(logged).not.toContain(secret);
    warn.mockRestore();
    error.mockRestore();
  });

  it("requires an https origin without a path", async () => {
    const token = await owner();
    for (const allowedOrigin of [
      "http://finance.example.test",
      "https://finance.example.test/app",
      "nope",
    ]) {
      const res = await create(token, { name: "x", scopes: ["IMPORT_PLANNER"], allowedOrigin });
      expect(res.status).toBe(422);
    }
  });

  it("accepts the right token, scope and origin, and records use", async () => {
    const token = await owner();
    const { secret } = (await create(token)).json.data;
    const caller = await requireToken(bearer(secret), "IMPORT_PLANNER");
    expect(caller.userId).toBe((await prisma.user.findFirstOrThrow()).id);
    expect((await prisma.apiToken.findFirstOrThrow()).lastUsedAt).not.toBeNull();
  });

  it("rejects a wrong secret (401), wrong scope or origin (403), and revoked tokens (403)", async () => {
    const token = await owner();
    const { secret, token: meta } = (await create(token)).json.data;
    const tampered = `${secret.slice(0, -2)}xx`;
    expect((await errorOf(requireToken(bearer(tampered), "IMPORT_PLANNER")))?.code).toBe(
      "UNAUTHENTICATED",
    );
    expect((await errorOf(requireToken(bearer("not-a-token"), "IMPORT_PLANNER")))?.code).toBe(
      "UNAUTHENTICATED",
    );
    expect((await errorOf(requireToken(bearer(secret), "READ_ALL")))?.code).toBe("FORBIDDEN");
    expect(
      (await errorOf(requireToken(bearer(secret, "https://evil.example"), "IMPORT_PLANNER")))?.code,
    ).toBe("FORBIDDEN");

    const revoked = await call<TokenJson>(revokeRoute as Handler, `/api/tokens/${meta.id}/revoke`, {
      token,
      params: { id: meta.id },
    });
    expect(revoked.json.data.revokedAt).not.toBeNull();
    expect((await errorOf(requireToken(bearer(secret), "IMPORT_PLANNER")))?.code).toBe("FORBIDDEN");
  });

  it("ignores session cookies on token checks", async () => {
    const token = await owner();
    const req = new Request(`${ORIGIN}/api/ext/v1/ingest/planner`, {
      method: "POST",
      headers: { cookie: `plos_session=${token}`, origin: PLANNER },
    });
    expect((await errorOf(requireToken(req, "IMPORT_PLANNER")))?.code).toBe("UNAUTHENTICATED");
  });
});
