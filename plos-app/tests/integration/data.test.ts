import { readdirSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { POST as deletePost } from "@/app/api/account/delete/route";
import { GET as aiUsageGet } from "@/app/api/ai-usage/route";
import { POST as backupPost } from "@/app/api/cron/backup-recorded/route";
import { GET as exportGet } from "@/app/api/data/export/route";
import { POST as restorePost } from "@/app/api/data/restore/route";
import { GET as diagnosticsGet } from "@/app/api/diagnostics/route";
import { toDbDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { createSession } from "@/server/auth/session";
import { hashPassword } from "@/server/auth/password";
import { deleteAccount } from "@/server/data/account";
import { EXPORT_SCHEMA_VERSION, EXPORT_TABLES, NOT_EXPORTED } from "@/server/data/tables";
import { ensureNotificationDefaults } from "@/server/notifications/prefs";
import { ensureDefaultPillars } from "@/server/pillars/defaults";

/** 13.1–13.4, 13.6: export, restore, delete account, diagnostics and backup records. */
const ORIGIN = "http://localhost:3000";
const PASSWORD = "correct horse battery staple";
type Handler = (
  req: NextRequest,
  ctx?: { params: Promise<Record<string, string>> },
) => Promise<NextResponse>;

let userId = "";
let token = "";

function request(opts: {
  method?: string;
  body?: unknown;
  form?: FormData;
  headers?: Record<string, string>;
}) {
  return new NextRequest(`${ORIGIN}/api/x`, {
    method: opts.method ?? "GET",
    headers: {
      origin: ORIGIN,
      cookie: `plos_session=${token}`,
      ...(opts.body !== undefined ? { "content-type": "application/json" } : {}),
      ...opts.headers,
    },
    body: opts.form ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body)),
  });
}

async function call<T = unknown>(handler: Handler, opts: Parameters<typeof request>[0] = {}) {
  const res = await handler(request(opts));
  return {
    status: res.status,
    res,
    json: (await res.json()) as { data: T; error?: { code: string; message: string } },
  };
}

async function exportText(): Promise<string> {
  const res = await (exportGet as Handler)(request({}));
  expect(res.status).toBe(200);
  expect(res.headers.get("content-disposition")).toMatch(
    /^attachment; filename="plos-export-\d{4}-\d{2}-\d{2}\.json"$/,
  );
  return res.text();
}

function restoreForm(content: string | Uint8Array<ArrayBuffer>, confirmation = "RESTORE") {
  const form = new FormData();
  form.set("file", new File([content], "plos-export.json", { type: "application/json" }));
  form.set("confirmation", confirmation);
  return form;
}

/** Made-up data across modules, including the business ↔ north-star KPI loop. */
async function seed() {
  await ensureDefaultPillars(prisma, userId);
  await ensureNotificationDefaults(prisma, userId);
  const health = await prisma.pillar.findFirstOrThrow({ where: { userId, key: "HEALTH" } });
  const person = await prisma.person.create({ data: { userId, name: "Test Friend" } });
  await prisma.contactLog.create({
    data: { userId, personId: person.id, contactedOn: toDbDate("2026-12-01"), note: "Caught up" },
  });
  await prisma.keyDate.create({
    data: { userId, personId: person.id, title: "Friend's birthday", date: toDbDate("2000-03-14") },
  });
  await prisma.vision.create({
    data: { userId, title: "A test cabin", sortOrder: 0, imagePath: `${userId}/vision/cabin.jpg` },
  });
  const business = await prisma.business.create({
    data: { userId, name: "Test Bakery", slug: "test-bakery", type: "SERVICES" },
  });
  const kpi = await prisma.businessKpi.create({
    data: { userId, businessId: business.id, name: "Orders", unit: "orders" },
  });
  await prisma.business.update({ where: { id: business.id }, data: { northStarKpiId: kpi.id } });
  await prisma.kpiEntry.create({
    data: { userId, kpiId: kpi.id, weekStart: toDbDate("2026-11-30"), value: "12.5" },
  });
  const habit = await prisma.habit.create({ data: { userId, title: "Walk", pillarId: health.id } });
  await prisma.habitLog.create({
    data: { userId, habitId: habit.id, date: toDbDate("2026-12-01") },
  });
  const goal = await prisma.goal.create({
    data: {
      userId,
      title: "Walk more",
      pillarId: health.id,
      habitId: habit.id,
      measure: "HABIT_STREAK",
    },
  });
  await prisma.goalCriterion.create({
    data: { userId, goalId: goal.id, text: "Walk 5 days a week", metAt: new Date() },
  });
  const project = await prisma.project.create({
    data: { userId, title: "Bakery site", businessId: business.id },
  });
  const action = await prisma.aiAction.create({
    data: {
      userId,
      type: "task.create",
      tier: 1,
      status: "APPLIED",
      payload: { title: "Call the supplier" },
      sourceType: "CHAT_MESSAGE",
    },
  });
  const task = await prisma.task.create({
    data: {
      userId,
      title: "Call the supplier",
      projectId: project.id,
      goalId: goal.id,
      businessId: business.id,
      personId: person.id,
      aiActionId: action.id,
    },
  });
  await prisma.subtask.create({ data: { userId, taskId: task.id, title: "Find the number" } });
  await prisma.review.create({
    data: {
      userId,
      weekStart: toDbDate("2026-11-30"),
      status: "FINAL",
      finalisedAt: new Date("2026-12-06T12:00:00Z"),
      pillars: { create: [{ userId, pillarId: health.id, score: 6 }] },
    },
  });
  const category = await prisma.financeCategory.create({
    data: { userId, name: "Groceries", class: "SPEND" },
  });
  const batch = await prisma.importBatch.create({
    data: {
      userId,
      source: "FINANCE_CLARITY_CSV",
      contentHash: "hash-1",
      status: "APPLIED",
      totals: { SPEND: "100.00" },
    },
  });
  await prisma.financeTransaction.create({
    data: {
      userId,
      importBatchId: batch.id,
      occurredOn: toDbDate("2026-12-02"),
      direction: "EXPENSE",
      amount: "100.00",
      sourceCategory: "Groceries",
      categoryId: category.id,
      class: "SPEND",
      classSource: "CATEGORY",
      fingerprint: "fp-1",
    },
  });
  const chat = await prisma.chatSession.create({ data: { userId, title: "Test chat" } });
  await prisma.chatMessage.create({
    data: { userId, sessionId: chat.id, role: "USER", content: "Hello" },
  });
  // Not exported: devices and tokens hold secrets.
  await prisma.pushSubscription.create({
    data: {
      userId,
      endpoint: "https://push.example.test/sub/data",
      p256dh: "secret-p256dh",
      auth: "secret-auth",
      deviceLabel: "Android · Chrome",
    },
  });
}

async function counts(): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const spec of EXPORT_TABLES) {
    out[spec.table] = await (
      prisma as unknown as Record<string, { count(a: object): Promise<number> }>
    )[spec.model]!.count({ where: { userId } });
  }
  return out;
}

beforeEach(async () => {
  await prisma.user.deleteMany();
  await prisma.rateLimit.deleteMany();
  await prisma.jobRun.deleteMany();
  userId = (
    await prisma.user.create({
      data: { email: "dr@example.test", passwordHash: await hashPassword(PASSWORD) },
    })
  ).id;
  token = (await createSession(userId, "vitest")).token;
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.jobRun.deleteMany();
  await prisma.$disconnect();
});

describe("export (FR-DAT-01)", () => {
  it("covers every user table, and nothing secret", async () => {
    const rows = await prisma.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name FROM information_schema.columns
      WHERE table_schema = 'public' AND column_name = 'user_id'`;
    const listed = [...EXPORT_TABLES.map((t) => t.table), ...NOT_EXPORTED].sort();
    expect(listed).toEqual(rows.map((r) => r.table_name).sort());
    const migrations = readdirSync(join(process.cwd(), "prisma", "migrations"))
      .filter((d) => /^\d/.test(d))
      .sort();
    expect(EXPORT_SCHEMA_VERSION).toBe(migrations.at(-1));

    await seed();
    const text = await exportText();
    const file = JSON.parse(text) as { tables: Record<string, unknown[]>; settings: object };
    expect(Object.keys(file.tables).sort()).toEqual(EXPORT_TABLES.map((t) => t.table).sort());
    expect(file.tables.tasks).toHaveLength(1);
    expect(file.settings).not.toHaveProperty("email");
    for (const secret of ["passwordHash", "tokenHash", "secretHash", "p256dh", "secret-auth"]) {
      expect(text).not.toContain(secret);
    }
  });
});

describe("restore (FR-DAT-02)", () => {
  it("round trip: export, wipe, restore gives the same rows", async () => {
    await seed();
    const before = await counts();
    const other = await createSession(userId, "other device");
    const text = await exportText();
    for (const spec of [...EXPORT_TABLES].reverse()) {
      await (prisma as unknown as Record<string, { deleteMany(a: object): Promise<unknown> }>)[
        spec.model
      ]!.deleteMany({ where: { userId } });
    }
    const res = await call<{ restoredCounts: Record<string, number> }>(restorePost, {
      method: "POST",
      form: restoreForm(text),
    });
    expect(res.status).toBe(200);
    expect(await counts()).toEqual(before);
    expect(res.json.data.restoredCounts.tasks).toBe(1);
    const business = await prisma.business.findFirstOrThrow({ where: { userId } });
    expect(business.northStarKpiId).not.toBeNull();
    expect(await prisma.session.count({ where: { id: other.sessionId } })).toBe(0);
    expect(await prisma.session.count({ where: { userId } })).toBe(1);
  });

  it("restores a gzip export from an earlier version into another account", async () => {
    await seed();
    await prisma.medication.create({
      data: {
        userId,
        name: "Vitamin D",
        dose: "1 tablet",
        timesMin: [480],
        startDate: toDbDate("2026-12-01"),
        createdAt: new Date("2026-12-01T04:00:00Z"),
      },
    });
    const file = JSON.parse(await exportText()) as {
      schemaVersion: string;
      tables: Record<string, Array<Record<string, unknown>>>;
    };
    // As that version wrote it: without the columns added since.
    file.schemaVersion = "202612112100_autopilot_r2a";
    for (const row of file.tables.medications!) delete row.scheduleFrom;
    for (const row of file.tables.tasks!) {
      delete row.repeatDay;
      delete row.systemKey;
    }
    for (const row of file.tables.chat_messages!) delete row.memoryIds;
    // Ids are unique across accounts, so the old account goes first.
    await prisma.user.delete({ where: { id: userId } });
    userId = (await prisma.user.create({ data: { email: "dr2@example.test", passwordHash: "x" } }))
      .id;
    token = (await createSession(userId, "vitest")).token;

    const res = await call<{ restoredCounts: Record<string, number>; picturesLeftOut: number }>(
      restorePost,
      {
        method: "POST",
        form: restoreForm(new Uint8Array(gzipSync(JSON.stringify(file)))),
      },
    );
    expect(res.status).toBe(200);
    expect(res.json.data).toMatchObject({
      restoredCounts: { tasks: 1, visions: 1, medications: 1 },
      picturesLeftOut: 1,
    });
    expect(await prisma.vision.findFirstOrThrow({ where: { userId } })).toMatchObject({
      title: "A test cabin",
      imagePath: null,
    });
    const medicine = await prisma.medication.findFirstOrThrow({ where: { userId } });
    expect(medicine.scheduleFrom).toEqual(new Date("2026-12-01T04:00:00Z"));
    const message = await prisma.chatMessage.findFirstOrThrow({ where: { userId } });
    expect(message.memoryIds).toEqual([]);
  });

  it("refuses a wrong confirmation, another version, or a reference outside the file", async () => {
    await seed();
    const text = await exportText();
    const unconfirmed = await call(restorePost, { method: "POST", form: restoreForm(text, "yes") });
    expect(unconfirmed.json.error?.code).toBe("VALIDATION_FAILED");

    const file = JSON.parse(text) as {
      schemaVersion: string;
      tables: Record<string, Array<Record<string, unknown>>>;
    };
    const old = await call(restorePost, {
      method: "POST",
      form: restoreForm(JSON.stringify({ ...file, schemaVersion: "2026_old" })),
    });
    expect(old.json.error?.code).toBe("IMPORT_INVALID_FORMAT");

    file.tables.tasks![0]!.projectId = "someone-elses-project";
    const foreign = await call<unknown>(restorePost, {
      method: "POST",
      form: restoreForm(JSON.stringify(file)),
    });
    expect(foreign.json.error).toMatchObject({
      code: "IMPORT_INVALID_FORMAT",
      message: "This file can't be restored: a row points at something that isn't in the file.",
    });
    expect(await prisma.task.count({ where: { userId } })).toBe(1);
  });
});

describe("delete account (FR-DAT-03)", () => {
  it("needs the password and DELETE; then nothing is left and stored files are removed", async () => {
    await seed();
    const wrong = await call(deletePost, {
      method: "POST",
      body: { password: "wrong", confirmation: "DELETE" },
    });
    expect(wrong.json.error?.code).toBe("VALIDATION_FAILED");
    const untyped = await call(deletePost, {
      method: "POST",
      body: { password: PASSWORD, confirmation: "delete" },
    });
    expect(untyped.json.error?.code).toBe("VALIDATION_FAILED");

    const removed: string[] = [];
    const result = await deleteAccount(
      userId,
      { password: PASSWORD, confirmation: "DELETE" },
      async (folder) => {
        removed.push(folder);
        return false;
      },
    );
    // Storage failed twice: the account is gone all the same, and the owner is told.
    expect(removed).toEqual([userId, userId]);
    expect(result).toEqual({ filesLeft: true });
    const left = await prisma.$queryRawUnsafe<Array<{ n: number }>>(
      [...EXPORT_TABLES.map((t) => t.table), ...NOT_EXPORTED]
        .map((t) => `SELECT count(*)::int AS n FROM "${t}" WHERE user_id = $1`)
        .join(" UNION ALL "),
      userId,
    );
    expect(left.reduce((sum, r) => sum + r.n, 0)).toBe(0);
  });

  it("clears the cookie through the endpoint", async () => {
    const res = await call(deletePost, {
      method: "POST",
      body: { password: PASSWORD, confirmation: "DELETE" },
    });
    expect(res.status).toBe(200);
    expect(res.res.headers.get("set-cookie")).toMatch(/plos_session=;/);
    expect(await prisma.user.count({ where: { id: userId } })).toBe(0);
  });
});

describe("diagnostics and backups (13.4–13.5)", () => {
  it("reports ticks, backups, failures and AI usage; the backup record is repeat-safe", async () => {
    const empty = await call<{ lastTickAt: string | null; lastBackupAt: string | null }>(
      diagnosticsGet,
    );
    expect(empty.json.data).toMatchObject({ lastTickAt: null, lastBackupAt: null });

    await prisma.jobRun.createMany({
      data: [
        { key: "tick:t1", job: "tick", status: "SUCCEEDED", startedAt: new Date() },
        {
          key: `nudges:${userId}:x`,
          job: "nudges",
          userId,
          status: "FAILED",
          errorCode: "INTERNAL",
          startedAt: new Date(),
        },
      ],
    });
    await prisma.aiUsage.createMany({
      data: [
        {
          userId,
          feature: "chat",
          model: "m",
          tokensIn: 100,
          tokensOut: 50,
          costEstimate: "0.0100",
          latencyMs: 5,
          outcome: "OK",
        },
        {
          userId,
          feature: "chat",
          model: "m",
          tokensIn: 10,
          tokensOut: 5,
          costEstimate: "0.0010",
          latencyMs: 5,
          outcome: "OK",
        },
      ],
    });

    const bad = await call(backupPost, {
      method: "POST",
      body: { sizeBytes: 1000 },
      headers: { authorization: "Bearer wrong-secret" },
    });
    expect(bad.status).toBe(401);
    const cron = { authorization: `Bearer ${process.env.CRON_SECRET}` };
    expect(
      (await call(backupPost, { method: "POST", body: { sizeBytes: 1000 }, headers: cron })).status,
    ).toBe(200);
    expect(
      (await call(backupPost, { method: "POST", body: { sizeBytes: 2000 }, headers: cron })).status,
    ).toBe(200);
    expect(await prisma.jobRun.count({ where: { job: "backup" } })).toBe(1);

    const d = await call<{
      lastTickAt: string | null;
      lastBackupAt: string | null;
      jobFailures: Array<{ job: string; errorCode: string }>;
      aiUsageThisMonth: { calls: number; tokensIn: number; costEstimate: string };
    }>(diagnosticsGet);
    expect(d.json.data.lastTickAt).not.toBeNull();
    expect(d.json.data.lastBackupAt).not.toBeNull();
    expect(d.json.data.jobFailures).toEqual([
      expect.objectContaining({ job: "nudges", errorCode: "INTERNAL" }),
    ]);
    expect(d.json.data.aiUsageThisMonth).toEqual({
      calls: 2,
      tokensIn: 110,
      tokensOut: 55,
      costEstimate: "0.0110",
      costMeasured: true,
    });

    // F10: one row per check; the failure warns, imports never made are Off.
    const checks = await call<{
      checks: Array<{ key: string; status: string; count: number | null }>;
    }>(diagnosticsGet);
    const byKey = Object.fromEntries(checks.json.data.checks.map((c) => [c.key, c]));
    expect(Object.keys(byKey)).toHaveLength(8);
    expect(byKey.scheduler).toMatchObject({ status: "WARN", count: 1 });
    expect(byKey.backup).toMatchObject({ status: "OK" });
    expect(byKey.finance_import).toMatchObject({ status: "OFF" });
    expect(byKey.approvals).toMatchObject({ status: "OK", count: 0 });

    const usage = await call<{ rows: Array<{ feature: string; calls: number }> }>(aiUsageGet);
    expect(usage.json.data.rows).toEqual([expect.objectContaining({ feature: "chat", calls: 2 })]);
  });
});
