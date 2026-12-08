import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { POST as plannerUpload } from "@/app/api/imports/planner/route";
import { POST as confirmPost } from "@/app/api/imports/[id]/confirm/route";
import {
  OPTIONS as ingestOptions,
  POST as ingestPost,
} from "@/app/api/ext/v1/ingest/planner/route";
import { prisma } from "@/lib/db";
import { createSession } from "@/server/auth/session";
import { createToken, revokeToken } from "@/server/auth/tokens";

/** IMPLEMENTATION-PLAN 9.6–9.7: planner snapshots, file upload and direct sync (API §8). */
const ORIGIN = "http://localhost:3000";
const PLANNER = "https://finance.wishveshujawane.in";
let userId = "";
let session = "";

/** Fake planner data in the backup shape (planner-store.ts). */
const plan = (over: Record<string, unknown> = {}) => ({
  sampleData: false,
  profile: { age: 30, monthlyIncome: 100000, monthlyExpenses: 60000 },
  holdings: [
    {
      id: "h1",
      name: "Index fund",
      category: "Mutual funds · Index",
      value: 500000.5,
      invested: 400000,
      sip: 10000,
    },
    { id: "h2", name: "Bond", category: "Gold · SGB", value: 100000, invested: 90000, sip: 0 },
    { id: "h3", name: "Flat", category: "Real estate", value: 999, invested: 999, sip: 0 },
  ],
  assets: [
    { id: "a1", name: "Flat", amount: 3000000, group: "Home & property" },
    { id: "a2", name: "Savings", amount: 50000, group: "Savings account" },
  ],
  liabilities: [{ id: "l1", name: "Home loan", amount: 1500000, group: "Loan" }],
  inflows: [{ id: "i1", name: "Salary", amount: 100000, group: "Salary" }],
  outflows: [{ id: "o1", name: "Groceries", amount: 15000, group: "Essential" }],
  goals: [
    {
      id: "g1",
      name: "House",
      priority: "High",
      years: 5,
      current: 200000,
      target: 2000000,
      inflation: 6,
      stepUp: 5,
      sip: 20000,
    },
  ],
  assumptions: [
    { className: "Debt", expectedReturn: 6, shortWeight: 100, mediumWeight: 50, longWeight: 15 },
  ],
  ...over,
});

beforeEach(async () => {
  await prisma.user.deleteMany();
  userId = (
    await prisma.user.create({ data: { email: "planner@example.test", passwordHash: "x" } })
  ).id;
  session = (await createSession(userId, "vitest")).token;
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

type Handler = (req: NextRequest, ctx?: unknown) => Promise<NextResponse>;
const json = async (res: NextResponse) => ({
  status: res.status,
  body: (await res.json()) as {
    data: Record<string, unknown>;
    error?: { code: string; fields?: Record<string, string> };
  },
});

const upload = async (value: unknown) => {
  const form = new FormData();
  form.set(
    "file",
    new File([JSON.stringify(value)], "plan-backup.json", { type: "application/json" }),
  );
  return json(
    await (plannerUpload as Handler)(
      new NextRequest(`${ORIGIN}/api/imports/planner`, {
        method: "POST",
        headers: { origin: ORIGIN, cookie: `plos_session=${session}` },
        body: form,
      }),
    ),
  );
};

const ingest = async (secret: string, value: unknown, origin = PLANNER) =>
  (ingestPost as Handler)(
    new NextRequest(`${ORIGIN}/api/ext/v1/ingest/planner`, {
      method: "POST",
      headers: { authorization: `Bearer ${secret}`, origin, "content-type": "application/json" },
      body: JSON.stringify(value),
    }),
    { params: Promise.resolve({}) },
  );

const plannerToken = (scopes: Array<"IMPORT_PLANNER" | "READ_ALL"> = ["IMPORT_PLANNER"]) =>
  createToken(userId, { name: "Planner", scopes, allowedOrigin: PLANNER });

describe("planner file upload (FR-FIN-06)", () => {
  it("previews with the planner's totals, applies, then reports an identical file as unchanged", async () => {
    const up = await upload(plan());
    expect(up.status).toBe(201);
    expect(up.body.data).toMatchObject({
      status: "PREVIEW",
      counts: { holdings: 3, assets: 2, liabilities: 1, goals: 1 },
      // Assets 3,050,000 + unique holdings (Flat is also an asset) 600,000.50; liquid = savings + index fund.
      totals: {
        totalAssets: "3650000.50",
        totalLiabilities: "1500000.00",
        liquidAssets: "550000.50",
        netWorth: "2150000.50",
      },
    });
    const id = up.body.data.id as string;
    const done = await json(
      await (confirmPost as Handler)(
        new NextRequest(`${ORIGIN}/api/imports/${id}/confirm`, {
          method: "POST",
          headers: { origin: ORIGIN, cookie: `plos_session=${session}` },
        }),
        { params: Promise.resolve({ id }) },
      ),
    );
    expect(done.body.data).toMatchObject({ status: "CREATED", batchId: id });
    const snapshot = await prisma.plannerSnapshot.findFirstOrThrow({
      where: { userId },
      include: { holdings: true, lineItems: true, goals: true },
    });
    expect(snapshot.totalAssets.toFixed(2)).toBe("3650000.50");
    expect(snapshot.holdings.find((h) => h.externalId === "h2")?.isLiquid).toBe(false);
    expect(snapshot.lineItems).toHaveLength(5);
    expect(snapshot.goals[0]?.targetAmount.toFixed(2)).toBe("2000000.00");
    expect(await prisma.importBatch.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: "APPLIED",
      preview: null,
    });

    const same = await upload(plan());
    expect(same.body.data).toMatchObject({ id: null, status: "UNCHANGED" });
  });

  it("refuses sample data, other JSON and duplicate ids", async () => {
    expect((await upload(plan({ sampleData: true }))).body.error?.code).toBe("IMPORT_SAMPLE_DATA");
    expect((await upload({ hello: 1 })).body.error?.code).toBe("IMPORT_INVALID_FORMAT");
    const dup = await upload(plan({ goals: [plan().goals[0], plan().goals[0]] }));
    expect(dup.body.error).toMatchObject({
      code: "IMPORT_INVALID_FORMAT",
      fields: { "goals.1.id": "This id is used twice." },
    });
  });
});

describe("direct sync (API §8.1, §8.2)", () => {
  it("creates a snapshot, ignores identical content and records A → B → A", async () => {
    const { secret } = await plannerToken();
    const first = await json(await ingest(secret, plan()));
    expect(first.status).toBe(200);
    expect(first.body.data).toMatchObject({ status: "CREATED" });
    const again = await ingest(secret, plan());
    expect(again.headers.get("access-control-allow-origin")).toBe(PLANNER);
    expect((await json(again)).body.data).toMatchObject({
      status: "UNCHANGED",
      snapshotId: first.body.data.snapshotId,
    });

    const changed = plan({
      liabilities: [{ id: "l1", name: "Home loan", amount: 1400000, group: "Loan" }],
    });
    expect((await json(await ingest(secret, changed))).body.data.status).toBe("CREATED");
    expect((await json(await ingest(secret, plan()))).body.data.status).toBe("CREATED");
    expect(await prisma.plannerSnapshot.count({ where: { userId } })).toBe(3);
    expect(await prisma.importBatch.count({ where: { userId, source: "PLANNER_SYNC" } })).toBe(3);
  });

  it("rejects bad tokens, wrong scope or origin, revoked tokens, sample data and bad numbers", async () => {
    const { secret, token } = await plannerToken();
    expect((await ingest(`${secret.slice(0, -2)}xx`, plan())).status).toBe(401);
    expect((await ingest(secret, plan(), "https://evil.example")).status).toBe(403);
    const readOnly = await plannerToken(["READ_ALL"]);
    expect((await ingest(readOnly.secret, plan())).status).toBe(403);

    expect((await json(await ingest(secret, plan({ sampleData: true })))).body.error?.code).toBe(
      "IMPORT_SAMPLE_DATA",
    );
    const bad = await json(
      await ingest(secret, plan({ profile: { age: -1, monthlyIncome: 1, monthlyExpenses: 1 } })),
    );
    expect(bad).toMatchObject({
      status: 422,
      body: { error: { code: "VALIDATION_FAILED", fields: { "profile.age": expect.any(String) } } },
    });

    await revokeToken(userId, token.id);
    expect((await ingest(secret, plan())).status).toBe(403);
    expect(await prisma.plannerSnapshot.count()).toBe(0);
  });

  it("answers the preflight only for a registered origin", async () => {
    const preflight = (origin: string) =>
      (ingestOptions as Handler)(
        new NextRequest(`${ORIGIN}/api/ext/v1/ingest/planner`, {
          method: "OPTIONS",
          headers: { origin },
        }),
      );
    expect((await preflight(PLANNER)).status).toBe(403);
    const { token } = await plannerToken();
    const ok = await preflight(PLANNER);
    expect(ok.status).toBe(204);
    expect(Object.fromEntries(ok.headers)).toMatchObject({
      "access-control-allow-origin": PLANNER,
      "access-control-allow-methods": "POST",
      "access-control-allow-headers": "Authorization, Content-Type",
      "access-control-max-age": "600",
      vary: "Origin",
    });
    const evil = await preflight("https://evil.example");
    expect(evil.status).toBe(403);
    expect(evil.headers.get("access-control-allow-origin")).toBeNull();
    await revokeToken(userId, token.id);
    expect((await preflight(PLANNER)).status).toBe(403);
  });

  it("refuses other content types and oversized bodies", async () => {
    const { secret } = await plannerToken();
    const send = (body: string, type: string) =>
      (ingestPost as Handler)(
        new NextRequest(`${ORIGIN}/api/ext/v1/ingest/planner`, {
          method: "POST",
          headers: { authorization: `Bearer ${secret}`, origin: PLANNER, "content-type": type },
          body,
        }),
        { params: Promise.resolve({}) },
      );
    expect((await send("x", "text/plain")).status).toBe(415);
    expect((await send(`"${"x".repeat(1024 * 1024)}"`, "application/json")).status).toBe(413);
  });
});
