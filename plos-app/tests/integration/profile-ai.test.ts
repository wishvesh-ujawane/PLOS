import { NextRequest, type NextResponse } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as eventsPost } from "@/app/api/life-events/route";
import { POST as refreshPost } from "@/app/api/profile/refresh/route";
import { PATCH as sectionPatch } from "@/app/api/profile/sections/[id]/route";
import { prisma } from "@/lib/db";
import { fakeResult, setFakeResponder } from "@/server/ai/providers/fake";
import { AiError } from "@/server/ai/types";
import { createSession } from "@/server/auth/session";
import { runTick } from "@/server/jobs/runner";
import { ensureDefaultPillars } from "@/server/pillars/defaults";
import { ensureStarterRoutine } from "@/server/planning/service";
import { inputsHash, needsRewrite, refreshProfileAi } from "@/server/profile/ai";
import { ensureSections, getProfile } from "@/server/profile/service";

/** 10.9 AI-written About me (PRD FR-PRF-03..07), fake provider only. */
const ORIGIN = "http://localhost:3000";
type Handler = (
  req: NextRequest,
  ctx?: { params: Promise<Record<string, string>> },
) => Promise<NextResponse>;

let userId = "";
let token = "";

async function call<T = unknown>(
  handler: Handler,
  opts: { method?: string; body?: unknown; params?: Record<string, string> } = {},
) {
  const res = await handler(
    new NextRequest(`${ORIGIN}/api/x`, {
      method: opts.method ?? "POST",
      headers: {
        origin: ORIGIN,
        cookie: `plos_session=${token}`,
        ...(opts.body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    }),
    opts.params ? { params: Promise.resolve(opts.params) } : undefined,
  );
  return { status: res.status, json: (await res.json()) as { data: T; error?: { code: string } } };
}

const section = (key: "BASICS" | "PEOPLE" | "GOALS") =>
  prisma.profileSection.findFirstOrThrow({ where: { userId, key } });
const pillarSection = async (pillarKey: "HEALTH" | "CAREER") => {
  const pillar = await prisma.pillar.findFirstOrThrow({ where: { userId, key: pillarKey } });
  return prisma.profileSection.findFirstOrThrow({ where: { userId, pillarId: pillar.id } });
};

beforeEach(async () => {
  await prisma.user.deleteMany();
  await prisma.jobRun.deleteMany();
  await prisma.rateLimit.deleteMany();
  userId = (await prisma.user.create({ data: { email: "about@example.test", passwordHash: "x" } }))
    .id;
  token = (await createSession(userId, "vitest")).token;
  await ensureDefaultPillars(prisma, userId);
  // A real account has its routine (the context builder would otherwise create it mid-test).
  await ensureStarterRoutine(userId);
  await ensureSections(userId);
});

afterEach(() => setFakeResponder(null));

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("rewrite rules (pure)", () => {
  const inputs = {
    sectionId: "s",
    title: "Basics",
    pillarKey: null,
    facts: ["Work week: Mon–Fri"],
    memories: [],
    lifeEvents: [],
    ownerNotes: null,
    currentSummary: "Old summary",
  };

  it("hashes the inputs, not the current summary", () => {
    expect(inputsHash(inputs)).toBe(inputsHash({ ...inputs, currentSummary: "Newer" }));
    expect(inputsHash(inputs)).not.toBe(inputsHash({ ...inputs, ownerNotes: "Two kids" }));
  });

  it("never rewrites the owner's own summary", () => {
    expect(needsRewrite({ summaryAuthor: "OWNER", aiInputsHash: null }, "h")).toBe(false);
    expect(needsRewrite({ summaryAuthor: "AI", aiInputsHash: "h" }, "h")).toBe(false);
    expect(needsRewrite({ summaryAuthor: "AI", aiInputsHash: "old" }, "h")).toBe(true);
    expect(needsRewrite({ summaryAuthor: null, aiInputsHash: null }, "h")).toBe(true);
  });
});

describe("refreshProfileAi", () => {
  it("writes every section as an AI revision once, then only sections whose inputs changed", async () => {
    const first = await refreshProfileAi(userId);
    expect(first).toEqual({ rewritten: 13, aiStatus: "OK" });
    const basics = await section("BASICS");
    expect(basics).toMatchObject({ summaryAuthor: "AI", version: 2 });
    expect(basics.summary).toContain("You keep basics in view");
    expect(
      await prisma.profileRevision.findFirst({ where: { sectionId: basics.id, version: 2 } }),
    ).toMatchObject({ author: "AI", reason: "Written from your latest facts and notes." });

    expect((await refreshProfileAi(userId)).rewritten).toBe(0);

    await prisma.profileSection.update({
      where: { id: basics.id },
      data: { ownerNotes: "Two kids; school runs in the morning." },
    });
    expect((await refreshProfileAi(userId)).rewritten).toBe(1);
  });

  it("keeps a summary the owner wrote", async () => {
    const goals = await section("GOALS");
    expect(
      (
        await call(sectionPatch, {
          method: "PATCH",
          params: { id: goals.id },
          body: { summary: "My own words.", expectedVersion: goals.version },
        })
      ).status,
    ).toBe(200);
    await refreshProfileAi(userId);
    expect(await section("GOALS")).toMatchObject({
      summary: "My own words.",
      summaryAuthor: "OWNER",
    });
  });

  it("skips a Health summary that breaks the guardrail, and changes nothing when the AI fails", async () => {
    const health = await pillarSection("HEALTH");
    setFakeResponder((req) => {
      const json = /<data name="sections">\n([\s\S]*?)\n<\/data>/.exec(
        req.messages.at(-1)!.content,
      )![1]!;
      const ids = (JSON.parse(json) as Array<{ sectionId: string }>).map((s) => s.sectionId);
      return fakeResult(
        JSON.stringify({
          sections: ids.map((id) => ({
            sectionId: id,
            summary: id === health.id ? "Take 500 mg of magnesium every night." : "You plan well.",
            reason: "Updated.",
          })),
        }),
      );
    });
    await refreshProfileAi(userId);
    expect((await pillarSection("HEALTH")).summary).toBeNull();
    expect((await pillarSection("CAREER")).summary).toBe("You plan well.");

    setFakeResponder(() => {
      throw new AiError("AI_UNAVAILABLE");
    });
    await prisma.profileSection.update({ where: { id: health.id }, data: { ownerNotes: "Knee" } });
    expect(await refreshProfileAi(userId)).toEqual({ rewritten: 0, aiStatus: "FALLBACK" });
    expect((await getProfile(userId)).aiStatus).toBe("FALLBACK");
  });
});

describe("refresh, life events and the nightly job", () => {
  it("Refresh profile answers 202 and rewrites after the response", async () => {
    const res = await call<{ aiStatus: string }>(refreshPost);
    expect(res.status).toBe(202);
    expect(res.json.data).toEqual({ aiStatus: "OK" });
    expect((await section("BASICS")).summaryAuthor).toBe("AI");
  });

  it("a life event rewrites the affected sections and proposes follow-ups for approval", async () => {
    await refreshProfileAi(userId);
    const before = await section("PEOPLE");
    const res = await call(eventsPost, {
      body: { date: "2026-11-30", title: "Our second child was born", kind: "FAMILY" },
    });
    expect(res.status).toBe(201);
    // FAMILY events count for People; the section's inputs changed, so it's rewritten.
    expect((await section("PEOPLE")).version).toBe(before.version + 1);
    const followUp = await prisma.aiAction.findFirstOrThrow({ where: { userId } });
    expect(followUp).toMatchObject({
      type: "task.create",
      status: "PENDING",
      tier: 2,
      sourceType: "LIFE_EVENT",
    });
  });

  it("an owner's notes save after an AI rewrite isn't stale; a summary edit is", async () => {
    const basics = await section("BASICS");
    await refreshProfileAi(userId);
    const notes = await call(sectionPatch, {
      method: "PATCH",
      params: { id: basics.id },
      body: { ownerNotes: "Mornings are for school runs.", expectedVersion: basics.version },
    });
    expect(notes.status).toBe(200);
    const summary = await call(sectionPatch, {
      method: "PATCH",
      params: { id: basics.id },
      body: { summary: "Mine", expectedVersion: basics.version },
    });
    expect(summary.json.error?.code).toBe("CONFLICT");
    expect((await section("BASICS")).ownerNotes).toBe("Mornings are for school runs.");
  });

  it("the nightly job runs once per day from 2:00 AM IST", async () => {
    const night = new Date("2026-12-09T21:00:00Z"); // 2:30 AM IST on 10 Dec
    await runTick(night);
    await runTick(new Date(night.getTime() + 5 * 60_000));
    const runs = await prisma.jobRun.findMany({ where: { job: "profile", userId } });
    expect(runs.map((r) => [r.key, r.status])).toEqual([
      [`profile:${userId}:2026-12-10`, "SUCCEEDED"],
    ]);
  });
});
