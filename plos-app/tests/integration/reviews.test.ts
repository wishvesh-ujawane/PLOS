import { NextRequest, type NextResponse } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as boardGet } from "@/app/api/board/route";
import { POST as memoryApprove } from "@/app/api/memories/[id]/approve/route";
import { GET as pillarGet } from "@/app/api/pillars/[id]/route";
import { POST as draftPost } from "@/app/api/reviews/[id]/draft/route";
import { POST as finalisePost } from "@/app/api/reviews/[id]/finalise/route";
import { PUT as pillarPut } from "@/app/api/reviews/[id]/pillars/[pillarId]/route";
import { GET as reviewGet, PATCH as reviewPatch } from "@/app/api/reviews/[id]/route";
import { GET as reviewsGet, POST as reviewsPost } from "@/app/api/reviews/route";
import { addDays, istDayRange, toDbDate, todayIst, weekStart } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { fakeResult, setFakeResponder } from "@/server/ai/providers/fake";
import { AiError } from "@/server/ai/types";
import { createSession } from "@/server/auth/session";
import { runNudgeDetectors } from "@/server/nudges/service";
import { ensureDefaultPillars } from "@/server/pillars/defaults";
import { ensureStarterRoutine } from "@/server/planning/service";
import { prepareWeeklyDraft } from "@/server/reviews/service";

/** 11.1 Weekly review (PRD §7.4, API §7.9), fake AI provider only. */
const ORIGIN = "http://localhost:3000";
type Handler = (
  req: NextRequest,
  ctx?: { params: Promise<Record<string, string>> },
) => Promise<NextResponse>;

let userId = "";
let token = "";
let otherToken = "";
const lastWeek = addDays(weekStart(todayIst()), -7);

async function call<T = unknown>(
  handler: Handler,
  opts: {
    method?: string;
    body?: unknown;
    params?: Record<string, string>;
    as?: "other";
    path?: string;
  } = {},
) {
  const res = await handler(
    new NextRequest(`${ORIGIN}${opts.path ?? "/api/reviews"}`, {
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

interface Review {
  id: string;
  weekStart: string;
  status: "DRAFT" | "FINAL";
  aiDraftStatus: "PENDING" | "READY" | "FAILED";
  aiDraft: { pillars: Array<{ pillarKey: string; summary: string }> } | null;
  focusPillars: string[];
  pillars: Array<{
    pillarId: string;
    pillarKey: string;
    score: number | null;
    nowText: string | null;
    summary: string | null;
    updatedAt: string;
  }>;
  weekStats: {
    overall: { tasksDone: number; tasksSlipped: number; habitsDone: number; habitsDue: number };
    pillars: Array<{
      pillarKey: string;
      tasksDone: number;
      tasksSlipped: number;
      habitsDone: number;
      habitsDue: number;
      doneTitles: string[];
    }>;
  };
  proposals: Array<{ id: string; title: string; status: string; source: { type: string } }>;
}

const start = (week = lastWeek, as?: "other") =>
  call<Review>(reviewsPost, { method: "POST", body: { weekStart: week }, ...(as ? { as } : {}) });
const pillarOf = (key: string) =>
  prisma.pillar.findFirstOrThrow({ where: { userId, key: key as "HEALTH" } });

beforeEach(async () => {
  await prisma.user.deleteMany();
  await prisma.rateLimit.deleteMany();
  userId = (await prisma.user.create({ data: { email: "review@example.test", passwordHash: "x" } }))
    .id;
  token = (await createSession(userId, "vitest")).token;
  await ensureDefaultPillars(prisma, userId);
  await ensureStarterRoutine(userId);
  const other = await prisma.user.create({
    data: { email: "review2@example.test", passwordHash: "x" },
  });
  otherToken = (await createSession(other.id, "vitest")).token;
  await ensureDefaultPillars(prisma, other.id);
});

afterEach(() => setFakeResponder(null));

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("starting a review", () => {
  it("creates one row per pillar pre-filled from the pillar, then returns the same draft", async () => {
    const health = await pillarOf("HEALTH");
    await prisma.pillar.update({ where: { id: health.id }, data: { nowText: "Walking twice" } });

    const first = await start();
    expect(first.status).toBe(201);
    expect(first.json.data.weekStart).toBe(lastWeek);
    expect(first.json.data.pillars).toHaveLength(8);
    expect(first.json.data.pillars.find((p) => p.pillarKey === "HEALTH")?.nowText).toBe(
      "Walking twice",
    );

    const again = await start();
    expect(again.status).toBe(200);
    expect(again.json.data.id).toBe(first.json.data.id);
    expect(await prisma.review.count({ where: { userId } })).toBe(1);
  });

  it("rejects a day that isn't a Monday and a week that hasn't started", async () => {
    expect((await start(addDays(lastWeek, 1))).json.error?.code).toBe("VALIDATION_FAILED");
    expect((await start(addDays(weekStart(todayIst()), 7))).json.error?.code).toBe(
      "VALIDATION_FAILED",
    );
  });

  it("counts the week's tasks and habits per pillar (FR-REV-02)", async () => {
    const health = await pillarOf("HEALTH");
    const inWeek = istDayRange(addDays(lastWeek, 2)).start;
    await prisma.task.createMany({
      data: [
        { userId, title: "Book a run", pillarId: health.id, completedAt: inWeek },
        { userId, title: "Stretch", pillarId: health.id, dueDate: toDbDate(addDays(lastWeek, 3)) },
        {
          userId,
          title: "Old one",
          pillarId: health.id,
          completedAt: istDayRange(addDays(lastWeek, -3)).start,
        },
      ],
    });
    const habit = await prisma.habit.create({
      data: {
        userId,
        title: "Walk",
        pillarId: health.id,
        createdAt: istDayRange(addDays(lastWeek, -10)).start,
      },
    });
    await prisma.habitLog.createMany({
      data: [0, 1, 2].map((d) => ({
        userId,
        habitId: habit.id,
        date: toDbDate(addDays(lastWeek, d)),
      })),
    });

    const review = (await start()).json.data;
    const h = review.weekStats.pillars.find((p) => p.pillarKey === "HEALTH")!;
    expect(h).toMatchObject({ tasksDone: 1, tasksSlipped: 1, habitsDone: 3, habitsDue: 7 });
    expect(h.doneTitles).toEqual(["Book a run"]);
    expect(review.weekStats.overall).toMatchObject({ tasksDone: 1, tasksSlipped: 1 });
  });
});

describe("the AI draft", () => {
  it("is written in the background with per-pillar summaries and proposed tasks in Approvals", async () => {
    const review = (await start()).json.data;
    const read = await call<Review>(reviewGet, { params: { id: review.id } });
    expect(read.json.data.aiDraftStatus).toBe("READY");
    expect(read.json.data.aiDraft?.pillars).toHaveLength(8);
    expect(read.json.data.proposals).toHaveLength(1);
    expect(read.json.data.proposals[0]).toMatchObject({
      status: "PENDING",
      source: { type: "REVIEW" },
    });
    // Review-proposed tasks always wait for approval (PRD §8.4).
    expect(await prisma.task.count({ where: { userId } })).toBe(0);
  });

  it("falls back to the raw numbers when the AI fails (FR-REV-05) and can be retried", async () => {
    setFakeResponder(() => {
      throw new AiError("AI_UNAVAILABLE");
    });
    const review = (await start()).json.data;
    const failed = (await call<Review>(reviewGet, { params: { id: review.id } })).json.data;
    expect(failed.aiDraftStatus).toBe("FAILED");
    expect(failed.aiDraft).toBeNull();
    expect(failed.weekStats.pillars).toHaveLength(8);

    setFakeResponder(null);
    const retry = await call<{ aiDraftStatus: string }>(draftPost, {
      method: "POST",
      params: { id: review.id },
    });
    expect(retry.status).toBe(202);
    const ready = (await call<Review>(reviewGet, { params: { id: review.id } })).json.data;
    expect(ready.aiDraftStatus).toBe("READY");
  });

  it("the Sunday job prepares this week's draft once", async () => {
    expect(await prepareWeeklyDraft(userId)).toBe("READY");
    expect(await prepareWeeklyDraft(userId)).toBe("SKIPPED");
    expect(await prisma.review.count({ where: { userId } })).toBe(1);
  });
});

describe("saving steps and finalising", () => {
  it("saves a pillar step, rejects stale or invalid input, and hides other owners' reviews", async () => {
    const review = (await start()).json.data;
    const row = review.pillars[0]!;
    const params = { id: review.id, pillarId: row.pillarId };

    const saved = await call<{ score: number; updatedAt: string }>(pillarPut, {
      method: "PUT",
      params,
      body: { score: 7, nowText: "Good", expectedUpdatedAt: row.updatedAt },
    });
    expect(saved.json.data.score).toBe(7);

    const stale = await call(pillarPut, {
      method: "PUT",
      params,
      body: { score: 6, expectedUpdatedAt: row.updatedAt },
    });
    expect(stale.json.error?.code).toBe("CONFLICT");
    const invalid = await call(pillarPut, { method: "PUT", params, body: { score: 11 } });
    expect(invalid.json.error?.code).toBe("VALIDATION_FAILED");

    const foreign = await call(reviewGet, { params: { id: review.id }, as: "other" });
    expect(foreign.status).toBe(404);
    const foreignPut = await call(pillarPut, {
      method: "PUT",
      params,
      body: { score: 2 },
      as: "other",
    });
    expect(foreignPut.status).toBe(404);
  });

  it("limits focus pillars to three", async () => {
    const review = (await start()).json.data;
    const tooMany = await call(reviewPatch, {
      method: "PATCH",
      params: { id: review.id },
      body: { focusPillars: ["HEALTH", "FINANCE", "CAREER", "MIND"] },
    });
    expect(tooMany.json.error?.code).toBe("VALIDATION_FAILED");
    const ok = await call<Review>(reviewPatch, {
      method: "PATCH",
      params: { id: review.id },
      body: { focusPillars: ["HEALTH", "MIND"] },
    });
    expect(ok.json.data.focusPillars).toEqual(["HEALTH", "MIND"]);
  });

  it("finalising copies scores and status to the pillars, once, and feeds history and the Board", async () => {
    const earlier = (await start(addDays(lastWeek, -7))).json.data;
    const health = earlier.pillars.find((p) => p.pillarKey === "HEALTH")!;
    await call(pillarPut, {
      method: "PUT",
      params: { id: earlier.id, pillarId: health.pillarId },
      body: { score: 5 },
    });
    await call(finalisePost, { method: "POST", params: { id: earlier.id } });

    const review = (await start()).json.data;
    await call(pillarPut, {
      method: "PUT",
      params: { id: review.id, pillarId: health.pillarId },
      body: { score: 8, nowText: "Running", nextText: "10k plan" },
    });
    const done = await call<Review>(finalisePost, { method: "POST", params: { id: review.id } });
    expect(done.json.data.status).toBe("FINAL");

    const pillar = await prisma.pillar.findUniqueOrThrow({ where: { id: health.pillarId } });
    expect(pillar).toMatchObject({ score: 8, nowText: "Running", nextText: "10k plan" });
    // Unrated pillars keep their score.
    const mind = await pillarOf("MIND");
    expect(mind.score).toBeNull();

    expect((await call(finalisePost, { method: "POST", params: { id: review.id } })).status).toBe(
      409,
    );
    const late = await call(pillarPut, {
      method: "PUT",
      params: { id: review.id, pillarId: health.pillarId },
      body: { score: 2 },
    });
    expect(late.status).toBe(409);

    const detail = await call<{ scoreHistory: Array<{ score: number }> }>(pillarGet, {
      params: { id: "HEALTH" },
      path: "/api/pillars/HEALTH",
    });
    expect(detail.json.data.scoreHistory.map((h) => h.score)).toEqual([5, 8]);
    const board = await call<{ pillars: Array<{ key: string; scoreDelta: number | null }> }>(
      boardGet,
      { path: "/api/board" },
    );
    expect(board.json.data.pillars.find((p) => p.key === "HEALTH")?.scoreDelta).toBe(3);

    const list = await call<Array<{ id: string; status: string }>>(reviewsGet);
    expect(list.json.data.map((r) => r.status)).toEqual(["FINAL", "FINAL"]);
  });
});

describe("finalising after the pillar was edited (D-30)", () => {
  it("keeps the pillar's newer text and writes only what changed in the review", async () => {
    const health = await pillarOf("HEALTH");
    await prisma.pillar.update({
      where: { id: health.id },
      data: { nowText: "Walking twice", targetText: "Run 5k", score: 4 },
    });
    const review = (await start()).json.data;
    // The AI draft and a retry replace `ai_draft`; the starting text must survive both.
    await call(draftPost, { method: "POST", params: { id: review.id } });

    await prisma.pillar.update({
      where: { id: health.id },
      data: { nowText: "Running daily", score: 7, statusUpdatedAt: new Date() },
    });
    await call(pillarPut, {
      method: "PUT",
      params: { id: review.id, pillarId: health.id },
      body: { nextText: "Buy shoes" },
    });
    await call(finalisePost, { method: "POST", params: { id: review.id } });
    expect(await prisma.pillar.findUniqueOrThrow({ where: { id: health.id } })).toMatchObject({
      nowText: "Running daily",
      targetText: "Run 5k",
      nextText: "Buy shoes",
      score: 7,
    });
  });
});

describe("lessons from reviews (F9, FR-AIM-06)", () => {
  it("proposes lessons that wait for approval; approved ones reach the next draft", async () => {
    const prompts: Record<string, string> = {};
    const LESSON = "Trains best before work";
    setFakeResponder((req) => {
      const text = req.messages.map((m) => m.content).join("\n");
      prompts[req.feature] = text;
      if (req.feature === "review_lessons") {
        const lessons = text.includes("Ran three mornings")
          ? [
              {
                kind: "PREFERENCE",
                pillar: "HEALTH",
                content: LESSON,
                salience: 4,
                sensitivity: "NORMAL",
              },
            ]
          : [];
        return fakeResult(JSON.stringify({ lessons }));
      }
      if (req.feature === "review_draft") return fakeResult('{"pillars":[],"tasks":[]}');
      return fakeResult('{"memories":[]}');
    });

    const earlier = (await start(addDays(lastWeek, -7))).json.data;
    const health = earlier.pillars.find((p) => p.pillarKey === "HEALTH")!;
    await call(pillarPut, {
      method: "PUT",
      params: { id: earlier.id, pillarId: health.pillarId },
      body: { nowText: "Skipped two runs after late nights" },
    });
    await call(finalisePost, { method: "POST", params: { id: earlier.id } });

    const review = (await start()).json.data;
    await call(pillarPut, {
      method: "PUT",
      params: { id: review.id, pillarId: health.pillarId },
      body: { nowText: "Ran three mornings before work" },
    });
    await call(finalisePost, { method: "POST", params: { id: review.id } });

    // This week and the recent ones go in, as data.
    expect(prompts.review_lessons).toContain('<data name="this_week">');
    expect(prompts.review_lessons).toContain("Ran three mornings before work");
    expect(prompts.review_lessons).toContain("Skipped two runs after late nights");
    const lesson = await prisma.aiMemory.findFirstOrThrow({
      where: { userId, sourceType: "REVIEW", content: LESSON },
    });
    // NORMAL, yet it waits: lessons always need the owner's approval (owner decision).
    expect(lesson).toMatchObject({ status: "PENDING", sourceId: review.id, kind: "PREFERENCE" });

    const before = (await start(weekStart(todayIst()))).json.data;
    expect(prompts.review_draft).not.toContain(LESSON);
    await prisma.review.delete({ where: { id: before.id } });

    const approved = await call(memoryApprove, {
      method: "POST",
      params: { id: lesson.id },
      path: `/api/memories/${lesson.id}/approve`,
    });
    expect(approved.status).toBe(200);
    await start(weekStart(todayIst()));
    expect(prompts.review_draft).toContain("Lessons from past weekly reviews");
    expect(prompts.review_draft).toContain(LESSON);
  });
});

describe("review due nudge (FR-REV-01)", () => {
  it("is raised on Sunday with no reviews, and cleared once a review is finalised", async () => {
    const sunday = addDays(weekStart(todayIst()), -1);
    const now = new Date(istDayRange(sunday).start.getTime() + 10 * 60 * 60 * 1000);
    await runNudgeDetectors(userId, { now });
    const open = () =>
      prisma.nudge.count({
        where: {
          userId,
          kind: "review_due",
          dismissedAt: null,
          actedAt: null,
          expiresAt: { gt: new Date() },
        },
      });
    expect(await open()).toBe(1);

    const review = (await start()).json.data;
    await call(finalisePost, { method: "POST", params: { id: review.id } });
    await runNudgeDetectors(userId, { now: new Date() });
    expect(await open()).toBe(0);
  });
});
