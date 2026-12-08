import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { DELETE as eventDelete, PATCH as eventPatch } from "@/app/api/life-events/[id]/route";
import { GET as eventsGet, POST as eventsPost } from "@/app/api/life-events/route";
import { POST as refreshPost } from "@/app/api/profile/refresh/route";
import { GET as profileGet } from "@/app/api/profile/route";
import { POST as restorePost } from "@/app/api/profile/sections/[id]/revisions/[revisionId]/restore/route";
import { GET as revisionsGet } from "@/app/api/profile/sections/[id]/revisions/route";
import { PATCH as sectionPatch } from "@/app/api/profile/sections/[id]/route";
import { toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { createSession } from "@/server/auth/session";
import { ensureDefaultPillars } from "@/server/pillars/defaults";
import { ensureStarterRoutine } from "@/server/planning/service";
import type { ProfileSectionDto } from "@/server/profile/service";

/** IMPLEMENTATION-PLAN 8.8: About me profile foundations (PRD §7.21). */
const ORIGIN = "http://localhost:3000";
type Handler = (
  req: NextRequest,
  ctx?: { params: Promise<Record<string, string>> },
) => Promise<NextResponse>;

let userId = "";
let token = "";
let otherToken = "";

async function call<T = unknown>(
  handler: Handler,
  opts: { method?: string; body?: unknown; params?: Record<string, string>; as?: "other" } = {},
) {
  const res = await handler(
    new NextRequest(`${ORIGIN}/api/x`, {
      method: opts.method ?? "GET",
      headers: {
        origin: ORIGIN,
        cookie: `plos_session=${opts.as ? otherToken : token}`,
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

const profile = async (as?: "other") =>
  (
    await call<{
      sections: ProfileSectionDto[];
      lifeEvents: Array<{ id: string; title: string }>;
      aiStatus: string;
    }>(profileGet, { as })
  ).json.data;

beforeEach(async () => {
  await prisma.user.deleteMany();
  userId = (
    await prisma.user.create({
      data: { email: "me@example.test", passwordHash: "x", firstName: "Asha" },
    })
  ).id;
  token = (await createSession(userId, "vitest")).token;
  await ensureDefaultPillars(prisma, userId);
  const other = await prisma.user.create({
    data: { email: "me2@example.test", passwordHash: "x" },
  });
  otherToken = (await createSession(other.id, "vitest")).token;
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("About me profile", () => {
  it("has basics, one section per pillar, and the four general sections, with facts", async () => {
    await ensureStarterRoutine(userId);
    const p = await profile();
    expect(p.aiStatus).toBe("FALLBACK");
    expect(p.sections).toHaveLength(13);
    expect(p.sections[0]!.title).toBe("Basics");
    expect(p.sections.slice(-4).map((s) => s.title)).toEqual([
      "How I work best",
      "Goals and priorities",
      "People and dates",
      "Patterns over time",
    ]);
    expect(p.sections.filter((s) => s.key === "PILLAR")).toHaveLength(8);
    expect(p.sections[0]!.facts[0]!.text).toMatch(/^Work week: Mon–Fri: work from office/);
    expect(p.sections.find((s) => s.key === "WORK_STYLE")!.facts.map((f) => f.code)).toContain(
      "deep_wfh",
    );
    // Reading again doesn't duplicate sections.
    await profile();
    expect(await prisma.profileSection.count({ where: { userId } })).toBe(13);
  });

  it("versions the owner's edits, refuses stale ones, and restores earlier versions", async () => {
    const basics = (await profile()).sections[0]!;
    const params = { id: basics.id };
    const first = await call<{ version: number }>(sectionPatch, {
      method: "PATCH",
      params,
      body: { ownerNotes: "Two kids; we moved to Pune in 2025.", expectedVersion: 1 },
    });
    expect(first.json.data.version).toBe(2);
    const stale = await call(sectionPatch, {
      method: "PATCH",
      params,
      body: { summary: "x", expectedVersion: 1 },
    });
    expect(stale.status).toBe(409);
    await call(sectionPatch, {
      method: "PATCH",
      params,
      body: { summary: "Early riser, office Mon–Fri.", expectedVersion: 2 },
    });

    const revisions = (
      await call<Array<{ id: string; version: number; reason: string }>>(revisionsGet, { params })
    ).json.data;
    expect(revisions.map((r) => [r.version, r.reason])).toEqual([
      [3, "You edited the summary"],
      [2, "You edited your notes"],
    ]);
    const restored = await call<{ version: number }>(restorePost, {
      method: "POST",
      params: { id: basics.id, revisionId: revisions[1]!.id },
    });
    expect(restored.json.data.version).toBe(4);
    const now = (await profile()).sections[0]!;
    expect(now).toMatchObject({
      summary: null,
      ownerNotes: "Two kids; we moved to Pune in 2025.",
      summaryAuthor: "OWNER",
      version: 4,
    });
    expect((await call(revisionsGet, { params, as: "other" })).status).toBe(404);
    expect(
      (
        await call(sectionPatch, {
          method: "PATCH",
          params,
          body: { ownerNotes: "x", expectedVersion: 4 },
          as: "other",
        })
      ).status,
    ).toBe(404);
  });

  it("records life events and shows them in the profile", async () => {
    const family = await prisma.pillar.findFirstOrThrow({
      where: { userId, key: "RELATIONSHIPS" },
    });
    const res = await call<{ id: string }>(eventsPost, {
      method: "POST",
      body: {
        date: todayIst(),
        title: "Our second child was born",
        kind: "FAMILY",
        pillarId: family.id,
      },
    });
    expect(res.status).toBe(201);
    await call(eventsPost, {
      method: "POST",
      body: { date: "2026-06-01", title: "Bought a home", kind: "HOME" },
    });
    const p = await profile();
    expect(p.lifeEvents.map((e) => e.title)).toEqual([
      "Our second child was born",
      "Bought a home",
    ]);
    expect(p.sections[0]!.facts.map((f) => f.text)).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^Latest life event: Our second child was born \(/),
      ]),
    );
    const rel = p.sections.find((s) => s.pillarKey === "RELATIONSHIPS")!;
    expect(rel.facts.some((f) => f.text.startsWith("Life event: Our second child was born"))).toBe(
      true,
    );

    const id = res.json.data.id;
    expect(
      (
        await call(eventPatch, {
          method: "PATCH",
          params: { id },
          body: { title: "x" },
          as: "other",
        })
      ).status,
    ).toBe(404);
    await call(eventPatch, { method: "PATCH", params: { id }, body: { notes: "A girl" } });
    expect((await call<Array<{ notes: string | null }>>(eventsGet, {})).json.data[0]!.notes).toBe(
      "A girl",
    );
    expect((await call(eventDelete, { method: "DELETE", params: { id } })).status).toBe(200);
    expect(await prisma.lifeEvent.count({ where: { userId } })).toBe(1);
    const bad = await call(eventsPost, {
      method: "POST",
      body: { date: "2026-02-30", title: "x", kind: "FAMILY" },
    });
    expect(bad.status).toBe(422);
    expect((await call<{ aiStatus: string }>(refreshPost, { method: "POST" })).status).toBe(202);
  });

  it("enforces the pillar CHECK", async () => {
    await expect(prisma.profileSection.create({ data: { userId, key: "PILLAR" } })).rejects.toThrow(
      /profile_sections_pillar_check/,
    );
    await expect(
      prisma.lifeEvent.create({
        data: { userId, date: toDbDate(todayIst()), title: "x", kind: "OTHER" },
      }),
    ).resolves.toBeTruthy();
  });
});
