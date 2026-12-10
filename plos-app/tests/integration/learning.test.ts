import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { DELETE as learningDelete, PATCH as learningPatch } from "@/app/api/learning/[id]/route";
import { GET as learningGet, POST as learningPost } from "@/app/api/learning/route";
import { addDays, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { createSession } from "@/server/auth/session";
import { runNudgeDetectors } from "@/server/nudges/service";
import { ensureDefaultPillars } from "@/server/pillars/defaults";

/** IMPLEMENTATION-PLAN 6.8: learning items with pillar, exam and voucher (API §7.14). */
const ORIGIN = "http://localhost:3000";
type Handler = (
  req: NextRequest,
  ctx?: { params: Promise<Record<string, string>> },
) => Promise<NextResponse>;

let userId = "";
let token = "";
let otherToken = "";
let pillar: Record<string, string> = {};
const today = todayIst();

async function call<T = unknown>(
  handler: Handler,
  path: string,
  opts: { method?: string; body?: unknown; params?: Record<string, string>; as?: "other" } = {},
) {
  const res = await handler(
    new NextRequest(`${ORIGIN}${path}`, {
      method: opts.method ?? "GET",
      headers: {
        origin: ORIGIN,
        cookie: `plos_session=${opts.as === "other" ? otherToken : token}`,
        ...(opts.body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    }),
    opts.params ? { params: Promise.resolve(opts.params) } : undefined,
  );
  return {
    status: res.status,
    json: (await res.json()) as {
      data: T;
      error?: { code: string; fields?: Record<string, string> };
    },
  };
}

interface Item {
  id: string;
  title: string;
  type: string;
  status: string;
  pillarId: string | null;
  progress: number;
  startedOn: string | null;
  completedOn: string | null;
  examDate: string | null;
  voucherValue: string | null;
  voucherCurrency: string | null;
  voucherExpiresOn: string | null;
  examInDays: number | null;
  voucherExpiresInDays: number | null;
}

const add = async (body: Record<string, unknown>) => {
  const res = await call<Item>(learningPost, "/api/learning", { method: "POST", body });
  expect(res.status).toBe(201);
  return res.json.data;
};
const patch = (id: string, body: Record<string, unknown>, as?: "other") =>
  call<Item>(learningPatch, "/x", { method: "PATCH", body, params: { id }, as });

beforeEach(async () => {
  await prisma.user.deleteMany();
  userId = (await prisma.user.create({ data: { email: "learn@example.test", passwordHash: "x" } }))
    .id;
  token = (await createSession(userId, "vitest")).token;
  await ensureDefaultPillars(prisma, userId);
  pillar = Object.fromEntries(
    (await prisma.pillar.findMany({ where: { userId } })).map((p) => [p.key, p.id]),
  );
  const other = await prisma.user.create({
    data: { email: "learn2@example.test", passwordHash: "x" },
  });
  otherToken = (await createSession(other.id, "vitest")).token;
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("learning items", () => {
  it("stores a certification with pillar, exam and voucher, and derives countdowns", async () => {
    const cert = await add({
      title: "Cloud Architect",
      type: "CERTIFICATION",
      pillarId: pillar.CAREER,
      examDate: addDays(today, 10),
      voucherValue: "150",
      voucherCurrency: "USD",
      voucherExpiresOn: addDays(today, 40),
    });
    expect(cert).toMatchObject({
      status: "ACTIVE",
      pillarId: pillar.CAREER,
      startedOn: today,
      voucherValue: "150.00",
      voucherCurrency: "USD",
      examInDays: 10,
      voucherExpiresInDays: null,
    });

    const soon = await patch(cert.id, { voucherExpiresOn: addDays(today, 30) });
    expect(soon.json.data.voucherExpiresInDays).toBe(30);

    // Paused items keep their alerts; completed ones don't.
    expect((await patch(cert.id, { status: "PAUSED" })).json.data.examInDays).toBe(10);
    const done = await patch(cert.id, { status: "COMPLETED" });
    expect(done.json.data).toMatchObject({
      progress: 100,
      completedOn: today,
      examInDays: null,
      voucherExpiresInDays: null,
    });
    const reopened = await patch(cert.id, { status: "ACTIVE" });
    expect(reopened.json.data.completedOn).toBeNull();
  });

  it("refuses invalid combinations with field errors", async () => {
    const bad = async (body: Record<string, unknown>, field: string) => {
      const res = await call(learningPost, "/api/learning", {
        method: "POST",
        body: { title: "X", ...body },
      });
      expect(res.status).toBe(422);
      expect(res.json.error?.fields?.[field]).toBeTruthy();
    };
    await bad({ type: "COURSE", examDate: addDays(today, 5) }, "examDate");
    await bad({ type: "CERTIFICATION", voucherValue: "100" }, "voucherCurrency");
    await bad({ voucherValue: "-1", voucherCurrency: "INR" }, "voucherValue");
    await bad({ voucherValue: "10", voucherCurrency: "EUR" }, "voucherCurrency");
    await bad({ totalUnits: 5, doneUnits: 6 }, "doneUnits");
    await bad({ pillarId: pillar.HEALTH }, "pillarId");

    // Changing the type away from certification while an exam date is set.
    const cert = await add({ title: "C", type: "CERTIFICATION", examDate: addDays(today, 5) });
    expect((await patch(cert.id, { type: "COURSE" })).status).toBe(422);
    expect((await patch(cert.id, { type: "COURSE", examDate: null })).status).toBe(200);
  });

  it("filters by status and pillar, hides archived items, and keeps items private", async () => {
    const a = await add({ title: "Book", type: "BOOK", pillarId: pillar.LEARNING });
    const b = await add({ title: "Course", status: "PAUSED" });
    const list = async (qs = "") =>
      (await call<Item[]>(learningGet, `/api/learning${qs}`)).json.data.map((i) => i.title);
    expect((await list()).sort()).toEqual(["Book", "Course"]);
    expect(await list("?status=PAUSED")).toEqual(["Course"]);
    expect(await list(`?pillarId=${pillar.LEARNING}`)).toEqual(["Book"]);

    await patch(b.id, { archived: true });
    expect(await list()).toEqual(["Book"]);
    expect((await list("?includeArchived=true")).sort()).toEqual(["Book", "Course"]);

    expect((await call<Item[]>(learningGet, "/api/learning", { as: "other" })).json.data).toEqual(
      [],
    );
    expect((await patch(a.id, { title: "Mine" }, "other")).status).toBe(404);
    expect(
      (await call(learningDelete, "/x", { method: "DELETE", params: { id: a.id }, as: "other" }))
        .status,
    ).toBe(404);
    expect(
      (await call(learningDelete, "/x", { method: "DELETE", params: { id: a.id } })).status,
    ).toBe(200);
    expect(await prisma.learningItem.count({ where: { userId } })).toBe(1);
  });

  it("enforces the exam, voucher and units CHECKs in the database", async () => {
    const base = { userId, title: "X" };
    await expect(
      prisma.learningItem.create({
        data: { ...base, type: "BOOK", examDate: new Date("2027-01-01") },
      }),
    ).rejects.toThrow(/learning_items_exam_check/);
    await expect(
      prisma.learningItem.create({ data: { ...base, voucherValue: "10" } }),
    ).rejects.toThrow(/learning_items_voucher_check/);
    await expect(
      prisma.learningItem.create({ data: { ...base, voucherValue: "10", voucherCurrency: "EUR" } }),
    ).rejects.toThrow(/learning_items_voucher_check/);
    await expect(
      prisma.learningItem.create({ data: { ...base, totalUnits: 3, doneUnits: 4 } }),
    ).rejects.toThrow(/learning_items_units_check/);
  });
});

describe("learning alerts", () => {
  it("nudges for a voucher within 30 days and an exam within 14, and clears when completed", async () => {
    const cert = await add({
      title: "Cloud Architect",
      type: "CERTIFICATION",
      pillarId: pillar.CAREER,
      examDate: addDays(today, 7),
      voucherValue: "150",
      voucherCurrency: "USD",
      voucherExpiresOn: addDays(today, 20),
    });
    await add({
      title: "Later",
      type: "CERTIFICATION",
      examDate: addDays(today, 15),
      voucherValue: "100",
      voucherCurrency: "INR",
      voucherExpiresOn: addDays(today, 31),
    });
    await runNudgeDetectors(userId);
    await runNudgeDetectors(userId);
    const open = async () =>
      (
        await prisma.nudge.findMany({
          where: {
            userId,
            kind: { in: ["voucher_expiry", "exam_date"] },
            dismissedAt: null,
            expiresAt: { gt: new Date() },
          },
          orderBy: { kind: "asc" },
        })
      ).map((n) => [n.dedupeKey, n.pillarId]);
    expect(await open()).toEqual([
      [`exam_date:${cert.id}:${addDays(today, 7)}`, pillar.CAREER],
      [`voucher_expiry:${cert.id}:${addDays(today, 20)}`, pillar.CAREER],
    ]);

    await patch(cert.id, { status: "COMPLETED" });
    await runNudgeDetectors(userId);
    expect(await open()).toEqual([]);
  });
});
