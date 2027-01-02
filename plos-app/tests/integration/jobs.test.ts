import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { POST as tickRoute } from "@/app/api/cron/tick/route";
import { toDbDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { completeBackupTasks, remindToBackUp } from "@/server/jobs/backup-task";
import type { JobDefinition } from "@/server/jobs/registry";
import { runTick } from "@/server/jobs/runner";
import { recordBackup } from "@/server/jobs/status";

/** IMPLEMENTATION-PLAN 5.4: jobs framework. */
const SECRET = process.env.CRON_SECRET as string;
// 10:00 AM IST.
const NOW = new Date("2026-12-07T04:30:00Z");
const DAY = 86_400_000;
const ago = (ms: number) => new Date(NOW.getTime() - ms);

let userId = "";

const tick = (authorization?: string) =>
  tickRoute(
    new NextRequest("http://localhost:3000/api/cron/tick", {
      method: "POST",
      headers: authorization ? { authorization } : {},
    }),
  );

function globalJob(name: string, run: () => Promise<Record<string, number>>): JobDefinition {
  return { name, scope: "global", key: (ctx) => `${name}:${ctx.today}`, run };
}

beforeEach(async () => {
  await prisma.jobRun.deleteMany();
  await prisma.rateLimit.deleteMany();
  await prisma.user.deleteMany();
  userId = (await prisma.user.create({ data: { email: "jobs@example.test", passwordHash: "x" } }))
    .id;
});

afterAll(async () => {
  await prisma.jobRun.deleteMany();
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("POST /api/cron/tick", () => {
  it("rejects a missing or wrong secret without running anything", async () => {
    expect((await tick()).status).toBe(401);
    expect((await tick("Bearer wrong-secret")).status).toBe(401);
    expect(await prisma.jobRun.count()).toBe(0);
  });

  it("replies 202 and records the tick", async () => {
    const res = await tick(`Bearer ${SECRET}`);
    expect(res.status).toBe(202);
    expect(await res.json()).toMatchObject({ ok: true, data: { accepted: true } });
    const ticks = await prisma.jobRun.findMany({ where: { job: "tick" } });
    expect(ticks).toHaveLength(1);
    expect(ticks[0]).toMatchObject({ status: "SUCCEEDED", key: expect.stringMatching(/^tick:/) });
  });
});

describe("backup reminder (owner decision 22 Dec 2026)", () => {
  const reminders = () =>
    prisma.task.findMany({ where: { userId, systemKey: { startsWith: "backup:" } } });
  const at = (days: number) => new Date(NOW.getTime() + days * DAY);
  const day = (days: number) => at(days).toISOString().slice(0, 10);

  beforeEach(async () => {
    await prisma.jobRun.create({
      data: { key: "tick:x", job: "tick", status: "SUCCEEDED", startedAt: NOW },
    });
  });

  it("adds one task when no backup is recent, and none while it's open", async () => {
    expect(await remindToBackUp(userId, day(0), at(0))).toBe(true);
    expect(await remindToBackUp(userId, day(1), at(1))).toBe(false);
    expect(await remindToBackUp(userId, day(9), at(9))).toBe(false);
    expect((await reminders()).map((t) => t.title)).toEqual(["Take a PLOS backup"]);
  });

  it("is ticked by the recorded backup, and comes back a week later", async () => {
    await remindToBackUp(userId, day(0), at(0));
    await recordBackup(day(0), 1000, at(0));
    await completeBackupTasks(at(0));
    expect((await reminders())[0]?.completedAt).not.toBeNull();
    expect(await remindToBackUp(userId, day(3), at(3))).toBe(false);
    expect(await remindToBackUp(userId, day(8), at(8))).toBe(true);
  });
});

describe("runTick", () => {
  it("runs each due job once, however many ticks arrive", async () => {
    const first = await runTick(NOW);
    expect(first).toEqual({ ran: 8, skipped: 0, failed: 0 });
    const keys = (await prisma.jobRun.findMany({ orderBy: { key: "asc" } })).map((r) => r.key);
    expect(keys).toEqual([
      `backup_task:${userId}:2026-12-07`,
      "chat_archive:2026-12-07",
      `doses:${userId}:2026-12-07T10`,
      `morning:${userId}:2026-12-07`,
      `notify:${userId}:2026-12-07T04:30Z`,
      `nudges:${userId}:2026-12-07T10`,
      `profile:${userId}:2026-12-07`,
      "tick:2026-12-07T04:30Z",
      "upkeep:2026-12-07",
    ]);

    // Only notification dispatch runs again: it has a key per 5-minute slot.
    expect(await runTick(new Date(NOW.getTime() + 5 * 60_000))).toEqual({
      ran: 1,
      skipped: 7,
      failed: 0,
    });
    const overlapping = await Promise.all([runTick(NOW), runTick(NOW)]);
    expect(overlapping.reduce((n, r) => n + r.ran, 0)).toBe(0);
    expect(await prisma.jobRun.count({ where: { job: "upkeep" } })).toBe(1);
  });

  it("overlapping first ticks still run a job only once", async () => {
    let runs = 0;
    const job = globalJob("probe", async () => {
      runs++;
      return { done: 1 };
    });
    await Promise.all([runTick(NOW, [job]), runTick(NOW, [job]), runTick(NOW, [job])]);
    expect(runs).toBe(1);
  });

  it("retries a failed job on later ticks, up to 3 attempts", async () => {
    let calls = 0;
    const flaky = globalJob("flaky", async () => {
      calls++;
      if (calls < 3) throw new Error("boom");
      return { done: 1 };
    });
    expect(await runTick(NOW, [flaky])).toMatchObject({ failed: 1 });
    expect(
      await prisma.jobRun.findUniqueOrThrow({ where: { key: "flaky:2026-12-07" } }),
    ).toMatchObject({ status: "FAILED", attempts: 1, errorCode: "Error" });
    await runTick(NOW, [flaky]);
    expect(await runTick(NOW, [flaky])).toMatchObject({ ran: 1 });
    const row = await prisma.jobRun.findUniqueOrThrow({ where: { key: "flaky:2026-12-07" } });
    expect(row).toMatchObject({
      status: "SUCCEEDED",
      attempts: 3,
      errorCode: null,
      counts: { done: 1 },
    });

    const broken = globalJob("broken", () => Promise.reject(new Error("boom")));
    for (let i = 0; i < 4; i++) await runTick(NOW, [broken]);
    expect(
      await prisma.jobRun.findUniqueOrThrow({ where: { key: "broken:2026-12-07" } }),
    ).toMatchObject({ status: "FAILED", attempts: 3 });
  });

  it("reclaims a run that crashed while RUNNING", async () => {
    await prisma.jobRun.create({
      data: {
        key: "probe:2026-12-07",
        job: "probe",
        status: "RUNNING",
        startedAt: ago(11 * 60_000),
      },
    });
    const job = globalJob("probe", async () => ({ done: 1 }));
    expect(await runTick(NOW, [job])).toMatchObject({ ran: 1 });
    expect(
      await prisma.jobRun.findUniqueOrThrow({ where: { key: "probe:2026-12-07" } }),
    ).toMatchObject({ status: "SUCCEEDED", attempts: 2 });
  });

  it("rejects job counts that aren't plain numbers", async () => {
    const leaky = globalJob(
      "leaky",
      async () => ({ note: "text" }) as unknown as Record<string, number>,
    );
    expect(await runTick(NOW, [leaky])).toMatchObject({ failed: 1 });
    const row = await prisma.jobRun.findUniqueOrThrow({ where: { key: "leaky:2026-12-07" } });
    expect(row.counts).toBeNull();
  });
});

describe("daily upkeep", () => {
  it("applies the retention rules (DATABASE §16)", async () => {
    const s = (tokenHash: string, expiresAt: Date) =>
      prisma.session.create({ data: { userId, tokenHash, expiresAt } });
    await s("expired", ago(1000));
    await s("live", new Date(NOW.getTime() + DAY));

    await prisma.passwordResetToken.createMany({
      data: [
        { userId, tokenHash: "r-old", expiresAt: ago(DAY + 1000) },
        { userId, tokenHash: "r-used", expiresAt: NOW, usedAt: ago(DAY + 1000) },
        { userId, tokenHash: "r-recent", expiresAt: ago(1000) },
      ],
    });
    const idem = { userId, requestHash: "h", responseStatus: 201, responseBody: {} };
    await prisma.idempotencyKey.createMany({
      data: [
        { ...idem, key: "old", createdAt: ago(7 * DAY + 1000) },
        { ...idem, key: "new", createdAt: ago(1000) },
      ],
    });
    await prisma.rateLimit.createMany({
      data: [
        { key: "old", windowStart: ago(DAY + 1000), count: 1 },
        { key: "new", windowStart: ago(60_000), count: 1 },
      ],
    });
    const nudge = { userId, kind: "x", title: "t", body: "b" };
    await prisma.nudge.createMany({
      data: [
        { ...nudge, dedupeKey: "x:1", dismissedAt: ago(15 * DAY) },
        { ...nudge, dedupeKey: "x:2", expiresAt: ago(15 * DAY) },
        { ...nudge, dedupeKey: "x:3", actedAt: ago(13 * DAY) },
        // Kept for a year once dismissed, or the same review would be asked for again.
        { ...nudge, kind: "decision_review", dedupeKey: "d:1", dismissedAt: ago(15 * DAY) },
        { ...nudge, kind: "decision_review", dedupeKey: "d:2", dismissedAt: ago(366 * DAY) },
        { ...nudge, kind: "decision_review", dedupeKey: "d:3", expiresAt: ago(15 * DAY) },
      ],
    });
    const action = { userId, type: "task.create", payload: {}, sourceType: "MANUAL" as const };
    await prisma.aiAction.createMany({
      data: [
        { ...action, tier: 2, status: "PENDING", expiresAt: ago(1000) },
        { ...action, tier: 0, status: "APPLIED", createdAt: ago(366 * DAY) },
        { ...action, tier: 0, status: "APPLIED" },
        // Says which Inbox text a Library item came from (FR-LIB-05).
        {
          ...action,
          type: "note.create",
          tier: 2,
          status: "APPROVED",
          sourceType: "INBOX",
          sourceId: "item",
          targetType: "note",
          targetId: "note",
          createdAt: ago(366 * DAY),
        },
      ],
    });
    await prisma.jobRun.create({
      data: { key: "old-run", job: "upkeep", status: "SUCCEEDED", startedAt: ago(181 * DAY) },
    });
    const log = {
      userId,
      type: "TEST" as const,
      channel: "EMAIL" as const,
      status: "SENT" as const,
    };
    await prisma.notificationLog.createMany({
      data: [
        { ...log, key: "log-old", createdAt: ago(181 * DAY) },
        { ...log, key: "log-new", createdAt: ago(DAY) },
      ],
    });
    // Rankings and feedback: kept 30 IST days (NOW is 7 Dec, so 7 Nov stays).
    await prisma.dailyRanking.createMany({
      data: ["2026-11-06", "2026-11-07"].map((d) => ({
        userId,
        date: toDbDate(d),
        items: [],
        computedAt: NOW,
      })),
    });
    const feedback = { userId, kind: "NOT_RELEVANT" as const };
    await prisma.rankingFeedback.createMany({
      data: [
        { ...feedback, candidateKey: "old", untilDate: toDbDate("2026-11-06") },
        { ...feedback, candidateKey: "new", untilDate: toDbDate("2026-11-07") },
      ],
    });

    await runTick(NOW);

    expect((await prisma.session.findMany()).map((r) => r.tokenHash)).toEqual(["live"]);
    expect((await prisma.passwordResetToken.findMany()).map((r) => r.tokenHash)).toEqual([
      "r-recent",
    ]);
    expect((await prisma.idempotencyKey.findMany()).map((r) => r.key)).toEqual(["new"]);
    expect((await prisma.rateLimit.findMany()).map((r) => r.key)).toEqual(["new"]);
    expect((await prisma.nudge.findMany({ where: { kind: "x" } })).map((r) => r.dedupeKey)).toEqual(
      ["x:3"],
    );
    expect(
      await prisma.nudge.findMany({
        where: { kind: "decision_review" },
        select: { dedupeKey: true },
      }),
    ).toEqual([{ dedupeKey: "d:1" }]);
    expect(await prisma.aiAction.count()).toBe(3);
    expect(await prisma.aiAction.count({ where: { status: "EXPIRED", decidedBy: "SYSTEM" } })).toBe(
      1,
    );
    expect(await prisma.jobRun.count({ where: { key: "old-run" } })).toBe(0);
    expect((await prisma.notificationLog.findMany()).map((r) => r.key)).toEqual(["log-new"]);
    expect(
      await prisma.dailyRanking.count({ where: { date: { lt: toDbDate("2026-11-07") } } }),
    ).toBe(0);
    expect(await prisma.dailyRanking.count({ where: { date: toDbDate("2026-11-07") } })).toBe(1);
    expect((await prisma.rankingFeedback.findMany()).map((r) => r.candidateKey)).toEqual(["new"]);
    const run = await prisma.jobRun.findUniqueOrThrow({ where: { key: "upkeep:2026-12-07" } });
    expect(run.counts).toMatchObject({
      sessions: 1,
      resetTokens: 2,
      idempotencyKeys: 1,
      rateLimits: 1,
      nudges: 4,
      aiActionsExpired: 1,
      aiActionsDeleted: 1,
      jobRuns: 1,
      notificationLogs: 1,
      rankings: 1,
      rankingFeedback: 1,
    });
  });
});
