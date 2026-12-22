import { NextRequest, type NextResponse } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as downloadRoute } from "@/app/api/ext/v1/app/android/download/route";
import { GET as latestRoute } from "@/app/api/ext/v1/app/android/latest/route";
import { prisma } from "@/lib/db";
import { setGithubTransport, type GithubResponse } from "@/server/app-updates/service";
import { createMobileSession, createSession } from "@/server/auth/session";

/**
 * Android app update endpoints at the route level (API §8.4): the app's bearer
 * session only, open to old versions, rate-limited. GitHub is always a stand-in.
 */
const ORIGIN = "http://localhost:3000";
const SIGNED = "https://release-assets.githubusercontent.com/file?sig=made-up";
type Handler = (req: NextRequest) => Promise<NextResponse>;

let userId = "";
let appToken = "";

const answer = (status: number, body: unknown = null, location: string | null = null) =>
  Promise.resolve<GithubResponse>({ status, location, json: async () => body });

async function call(handler: Handler, path: string, headers: Record<string, string>) {
  const res = await handler(new NextRequest(`${ORIGIN}${path}`, { headers }));
  return {
    status: res.status,
    json: (await res.json()) as { data?: Record<string, unknown>; error?: { code: string } },
  };
}
const asApp = (token = appToken) => ({ authorization: `Bearer ${token}` });

beforeEach(async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  await prisma.user.deleteMany();
  await prisma.rateLimit.deleteMany();
  userId = (await prisma.user.create({ data: { email: "up@example.test", passwordHash: "x" } })).id;
  appToken = (await createMobileSession(userId, "PLOS-Android/1.0 (test phone)")).token;
  setGithubTransport((path) =>
    path.includes("/releases/assets/")
      ? answer(302, null, SIGNED)
      : answer(200, [
          {
            tag_name: "android-stage-v12",
            name: "1.4",
            body: "Faster sync.",
            draft: false,
            published_at: "2026-12-18T04:00:00Z",
            assets: [
              {
                id: 7,
                name: "plos-stage-12.apk",
                size: 41_000_000,
                digest: `sha256:${"a".repeat(64)}`,
              },
            ],
          },
        ]),
  );
});

afterEach(() => setGithubTransport(null));

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.rateLimit.deleteMany();
  await prisma.$disconnect();
});

describe("Android app updates (API §8.4)", () => {
  it("answers the app without a version header, so an old app can still update", async () => {
    const latest = await call(latestRoute, "/api/ext/v1/app/android/latest", asApp());
    expect(latest.status).toBe(200);
    expect(latest.json.data).toMatchObject({
      status: "OK",
      versionCode: 12,
      versionName: "1.4",
      minSupportedVersionCode: 1,
    });

    const link = await call(
      downloadRoute,
      "/api/ext/v1/app/android/download?versionCode=12",
      asApp(),
    );
    expect(link.status).toBe(200);
    expect(link.json.data).toEqual({ url: SIGNED });
  });

  it("refuses a web cookie session and an unknown token", async () => {
    const web = (await createSession(userId, "vitest")).token;
    const cookie = { cookie: `plos_session=${web}`, origin: ORIGIN };
    expect((await call(latestRoute, "/api/ext/v1/app/android/latest", cookie)).status).toBe(401);
    expect(
      (await call(downloadRoute, "/api/ext/v1/app/android/download?versionCode=12", cookie)).status,
    ).toBe(401);
    expect(
      (await call(latestRoute, "/api/ext/v1/app/android/latest", asApp("plos_ms_made-up"))).status,
    ).toBe(401);
  });

  it("validates the version and reports a missing build or an unreachable GitHub", async () => {
    const download = (query: string) =>
      call(downloadRoute, `/api/ext/v1/app/android/download${query}`, asApp());
    expect((await download("")).status).toBe(422);
    expect((await download("?versionCode=abc")).status).toBe(422);
    expect((await download("?versionCode=12&extra=1")).status).toBe(422);
    expect((await download("?versionCode=13")).json.error?.code).toBe("NOT_FOUND");

    setGithubTransport(() => answer(503));
    const down = await download("?versionCode=12");
    expect(down.status).toBe(502);
    expect(down.json.error?.code).toBe("UPDATE_UNAVAILABLE");
    const latest = await call(latestRoute, "/api/ext/v1/app/android/latest", asApp());
    expect(latest.json.data).toEqual({ status: "UNKNOWN", minSupportedVersionCode: 1 });
  });

  it("limits download links to 10 an hour", async () => {
    const download = () =>
      call(downloadRoute, "/api/ext/v1/app/android/download?versionCode=12", asApp());
    for (let i = 0; i < 10; i++) expect((await download()).status).toBe(200);
    expect((await download()).status).toBe(429);
  });
});
