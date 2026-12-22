import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextRequest, type NextResponse } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as approvePost } from "@/app/api/ai-actions/[id]/approve/route";
import { GET as importGet } from "@/app/api/imports/[id]/route";
import { POST as confirmPost } from "@/app/api/imports/[id]/confirm/route";
import { POST as lifeboardUpload } from "@/app/api/imports/lifeboard/route";
import { POST as completePost } from "@/app/api/onboarding/complete/route";
import { POST as profilePost } from "@/app/api/onboarding/profile/route";
import { POST as routinePost } from "@/app/api/onboarding/routine/route";
import { fromDbDate, toDbDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { setFakeResponder } from "@/server/ai/providers/fake";
import { AiError } from "@/server/ai/types";
import { createSession } from "@/server/auth/session";
import { ensureDefaultPillars } from "@/server/pillars/defaults";

/** 11.6 Onboarding: Life-Board import, profile import, routine and completion (fake AI). */
const ORIGIN = "http://localhost:3000";
type Handler = (
  req: NextRequest,
  ctx?: { params: Promise<Record<string, string>> },
) => Promise<NextResponse>;

let userId = "";
let token = "";
let otherToken = "";

const backup = () =>
  readFileSync(join(process.cwd(), "tests", "fixtures", "lifeboard", "backup.json"), "utf8");

async function call<T = unknown>(
  handler: Handler,
  opts: { method?: string; body?: unknown; params?: Record<string, string>; as?: string } = {},
) {
  const res = await handler(
    new NextRequest(`${ORIGIN}/api/x`, {
      method: opts.method ?? "POST",
      headers: {
        origin: ORIGIN,
        cookie: `plos_session=${opts.as ?? token}`,
        ...(opts.body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    }),
    opts.params ? { params: Promise.resolve(opts.params) } : undefined,
  );
  return {
    status: res.status,
    json: (await res.json()) as { data: T; error?: { code: string; message: string } },
  };
}

interface Preview {
  id: string;
  counts: Record<string, number>;
  notices: string[];
}

async function upload(text: string) {
  const form = new FormData();
  form.set("file", new File([text], "life-board-backup.json", { type: "application/json" }));
  const res = await (lifeboardUpload as Handler)(
    new NextRequest(`${ORIGIN}/api/imports/lifeboard`, {
      method: "POST",
      headers: { origin: ORIGIN, cookie: `plos_session=${token}` },
      body: form,
    }),
  );
  return {
    status: res.status,
    json: (await res.json()) as { data: Preview; error?: { code: string; message: string } },
  };
}

beforeEach(async () => {
  await prisma.user.deleteMany();
  await prisma.rateLimit.deleteMany();
  userId = (await prisma.user.create({ data: { email: "onb@example.test", passwordHash: "x" } }))
    .id;
  token = (await createSession(userId, "vitest")).token;
  await ensureDefaultPillars(prisma, userId);
  const other = await prisma.user.create({
    data: { email: "onb2@example.test", passwordHash: "x" },
  });
  otherToken = (await createSession(other.id, "vitest")).token;
});

afterEach(() => setFakeResponder(null));

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("Life-Board import (FR-ONB-02)", () => {
  it("previews, then writes every area in one go", async () => {
    // An entry that already exists keeps what the owner wrote in PLOS.
    await prisma.dailyEntry.create({
      data: { userId, date: toDbDate("2026-11-29"), oneThing: "Already planned" },
    });
    const preview = await upload(backup());
    expect(preview.status).toBe(201);
    expect(preview.json.data.counts).toEqual({
      pillars: 6,
      focus: 1,
      journalDays: 2,
      visions: 1,
      projects: 3,
      inbox: 2,
      reviews: 2,
    });
    expect(preview.json.data.notices).toContain(
      "1 vision photo isn't imported. Add it again on the Vision board.",
    );

    const other = await call(importGet, {
      method: "GET",
      params: { id: preview.json.data.id },
      as: otherToken,
    });
    expect(other.json.error?.code).toBe("NOT_FOUND");
    const otherConfirm = await call(confirmPost, {
      params: { id: preview.json.data.id },
      as: otherToken,
    });
    expect(otherConfirm.json.error?.code).toBe("NOT_FOUND");

    const done = await call<{ status: string; created: Record<string, number> }>(confirmPost, {
      params: { id: preview.json.data.id },
    });
    expect(done.json.data).toMatchObject({
      status: "APPLIED",
      created: {
        pillars: 6,
        focus: 1,
        journalDays: 2,
        visions: 1,
        projects: 3,
        inbox: 2,
        reviews: 2,
      },
    });

    const health = await prisma.pillar.findFirstOrThrow({ where: { userId, key: "HEALTH" } });
    expect(health).toMatchObject({ score: 6, nextText: "Walk after dinner" });
    expect(await prisma.focus.findFirstOrThrow({ where: { userId } })).toMatchObject({
      text: "Ship the test app to ten users",
      status: "ACTIVE",
    });
    const days = await prisma.dailyEntry.findMany({ where: { userId }, orderBy: { date: "asc" } });
    expect(
      days.map((d) => [fromDbDate(d.date), d.oneThing, Boolean(d.oneThingDoneAt), d.offTrack]),
    ).toEqual([
      ["2026-11-27", "Write the landing page", true, null],
      ["2026-11-29", "Already planned", false, "Too many meetings"],
    ]);
    expect(await prisma.vision.count({ where: { userId, imagePath: null } })).toBe(1);
    expect(
      (await prisma.project.findMany({ where: { userId }, orderBy: { title: "asc" } })).map(
        (p) => p.stage,
      ),
    ).toEqual(["PARKED", "IDEA", "FOCUS"]);
    expect(await prisma.inboxItem.count({ where: { userId, state: "PARKED" } })).toBe(1);
    const reviews = await prisma.review.findMany({
      where: { userId },
      include: { pillars: true },
      orderBy: { weekStart: "asc" },
    });
    expect(reviews.map((r) => [fromDbDate(r.weekStart), r.status, r.pillars.length])).toEqual([
      ["2026-11-16", "FINAL", 2],
      ["2026-11-23", "FINAL", 1],
    ]);
  });

  it("importing the same backup again adds nothing", async () => {
    const first = await upload(backup());
    await call(confirmPost, { params: { id: first.json.data.id } });
    // What the owner has written since is newer than the backup.
    const health = await prisma.pillar.findFirstOrThrow({ where: { userId, key: "HEALTH" } });
    await prisma.pillar.update({
      where: { id: health.id },
      data: { score: 9, nowText: "Running daily", nextText: null },
    });
    const again = await upload(backup());
    expect(again.json.data.notices[0]).toContain("imported before");
    expect(again.json.data.notices).toContain(
      "You already have a 90-day focus, so the backup's focus isn't imported.",
    );
    const done = await call<{ created: Record<string, number> }>(confirmPost, {
      params: { id: again.json.data.id },
    });
    expect(done.json.data.created).toEqual({
      pillars: 1, // Health's empty "next" was filled in again.
      focus: 0,
      journalDays: 0,
      visions: 0,
      projects: 0,
      inbox: 0,
      reviews: 0,
    });
    expect(await prisma.project.count({ where: { userId } })).toBe(3);
    expect(await prisma.pillar.findUniqueOrThrow({ where: { id: health.id } })).toMatchObject({
      score: 9,
      nowText: "Running daily",
      nextText: "Walk after dinner",
    });
  });

  it("names the problem with a file that isn't a backup and writes nothing", async () => {
    const notJson = await upload("{ not json");
    expect(notJson.status).toBe(422);
    expect(notJson.json.error).toMatchObject({
      code: "IMPORT_INVALID_FORMAT",
      message: "This isn't a Life-Board backup: it isn't valid JSON.",
    });
    const noAreas = await upload(JSON.stringify({ holdings: [] }));
    expect(noAreas.json.error?.message).toBe(
      "This isn't a Life-Board backup: It has no life areas.",
    );
    expect(await prisma.importBatch.count({ where: { userId } })).toBe(0);
  });
});

interface ProfileResult {
  proposals: Array<{ id: string; kind: string; type: string; title: string }>;
  routine: Record<string, unknown> | null;
  aiStatus: string;
}

describe("profile import (FR-ONB-03)", () => {
  const MARKDOWN = "# About me\nI live in Testville. My sister Asha Example...";

  it("turns the profile into proposals that all wait for approval", async () => {
    const res = await call<ProfileResult>(profilePost, { body: { markdown: MARKDOWN } });
    expect(res.status).toBe(200);
    const { proposals, routine } = res.json.data;
    expect(proposals.map((p) => [p.kind, p.type]).sort()).toEqual([
      ["ACTION", "goal.create"],
      ["ACTION", "key_date.create"],
      ["ACTION", "person.create"],
      ["MEMORY", "memory.create"],
      ["MEMORY", "memory.create"],
    ]);
    expect(await prisma.aiMemory.count({ where: { userId, status: "ACTIVE" } })).toBe(0);
    expect(await prisma.person.count({ where: { userId } })).toBe(0);
    expect(routine).toEqual({
      wakeMin: 390,
      workStartMin: 570,
      workEndMin: 1080,
      sideProjectWeekday: { startMin: 1200, endMin: 1260 },
      quietStartMin: 1350,
      quietEndMin: 390,
    });

    // Approving the person first links the key date to them.
    const person = proposals.find((p) => p.type === "person.create")!;
    const keyDate = proposals.find((p) => p.type === "key_date.create")!;
    expect((await call(approvePost, { params: { id: person.id } })).status).toBe(200);
    expect((await call(approvePost, { params: { id: keyDate.id } })).status).toBe(200);
    const saved = await prisma.keyDate.findFirstOrThrow({
      where: { userId },
      include: { person: true },
    });
    expect(saved).toMatchObject({ title: "Asha's birthday", repeatsYearly: true });
    expect(saved.person?.name).toBe("Asha Example");
  });

  it("a second import replaces undecided proposals and skips what PLOS already has", async () => {
    const first = await call<ProfileResult>(profilePost, { body: { markdown: MARKDOWN } });
    const person = first.json.data.proposals.find((p) => p.type === "person.create")!;
    await call(approvePost, { params: { id: person.id } });
    const second = await call<ProfileResult>(profilePost, { body: { markdown: MARKDOWN } });
    expect(second.json.data.proposals.map((p) => p.type).sort()).toEqual([
      "goal.create",
      "key_date.create",
    ]);
    expect(
      await prisma.aiAction.count({ where: { userId, status: "PENDING", type: "goal.create" } }),
    ).toBe(1);
  });

  it("reports AI_UNAVAILABLE when the AI is down; nothing is proposed", async () => {
    setFakeResponder(() => {
      throw new AiError("AI_UNAVAILABLE");
    });
    const res = await call(profilePost, { body: { markdown: MARKDOWN } });
    expect(res.status).toBe(503);
    expect(res.json.error?.code).toBe("AI_UNAVAILABLE");
    expect(await prisma.aiAction.count({ where: { userId } })).toBe(0);
  });
});

describe("routine and completion (FR-ONB-01)", () => {
  const ROUTINE = {
    wakeMin: 390,
    workStartMin: 570,
    workEndMin: 1080,
    sideProjectWeekday: { startMin: 1200, endMin: 1260 },
    sideProjectWeekend: null,
    quietStartMin: 1350,
    quietEndMin: 390,
  };

  it("saves weekday templates and quiet hours; an overlapping slot is refused", async () => {
    const bad = await call(routinePost, {
      body: { ...ROUTINE, sideProjectWeekday: { startMin: 1000, endMin: 1100 } },
    });
    expect(bad.status).toBe(422);
    expect(bad.json.error?.code).toBe("VALIDATION_FAILED");

    const res = await call<{ user: { quietStartMin: number } }>(routinePost, { body: ROUTINE });
    expect(res.json.data.user.quietStartMin).toBe(1350);
    const wfh = await prisma.templateBlock.findMany({
      where: { userId, workMode: "WFH" },
      orderBy: { startMin: "asc" },
    });
    expect(wfh.filter((b) => ["RITUAL", "DEEP_WORK"].includes(b.kind)).map((b) => b.title)).toEqual(
      ["Morning ritual", "Work", "Side project", "Evening ritual"],
    );
    // Starter meals that don't clash stay; the weekend templates are untouched.
    expect(wfh.some((b) => b.title === "Dinner")).toBe(true);
    expect(await prisma.templateBlock.count({ where: { userId, workMode: "SUNDAY" } })).toBe(8);
  });

  it("marks onboarding done once", async () => {
    const first = await call<{ user: { onboardedAt: string } }>(completePost);
    expect(first.json.data.user.onboardedAt).toBeTruthy();
    const again = await call<{ user: { onboardedAt: string } }>(completePost);
    expect(again.json.data.user.onboardedAt).toBe(first.json.data.user.onboardedAt);
  });
});
