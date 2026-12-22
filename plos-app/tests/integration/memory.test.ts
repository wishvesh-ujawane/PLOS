import { NextRequest, type NextResponse } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as approvalsGet } from "@/app/api/approvals/route";
import { POST as approvePost } from "@/app/api/memories/[id]/approve/route";
import { POST as rejectPost } from "@/app/api/memories/[id]/reject/route";
import { DELETE as memoryDelete, PATCH as memoryPatch } from "@/app/api/memories/[id]/route";
import { GET as memoriesGet, POST as memoriesPost } from "@/app/api/memories/route";
import { prisma } from "@/lib/db";
import { buildContext } from "@/server/ai/context";
import { fakeResult, setFakeResponder } from "@/server/ai/providers/fake";
import { createSession } from "@/server/auth/session";
import { saveJournal } from "@/server/journal/service";
import { extractMemories } from "@/server/memory/extract";
import { runMemoryUpkeep } from "@/server/memory/retrieval";
import { searchMemories } from "@/server/memory/service";
import { ensureDefaultPillars } from "@/server/pillars/defaults";
import { todayIst } from "@/lib/dates";

/** 10.4 Memory (PRD §8.2, §7.17; ARCHITECTURE §9.6; API §7.16), fake AI provider only. */
const ORIGIN = "http://localhost:3000";
type Handler = (
  req: NextRequest,
  ctx?: { params: Promise<Record<string, string>> },
) => Promise<NextResponse>;

let userId = "";
let token = "";
let otherToken = "";
let aiCalls = 0;

async function call<T = unknown>(
  handler: Handler,
  opts: {
    method?: string;
    body?: unknown;
    params?: Record<string, string>;
    as?: "other";
    query?: string;
  } = {},
) {
  const res = await handler(
    new NextRequest(`${ORIGIN}/api/x${opts.query ?? ""}`, {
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
    json: (await res.json()) as { data: T; error?: { code: string } },
  };
}

function scriptMemories(memories: unknown[]) {
  setFakeResponder(() => {
    aiCalls += 1;
    return fakeResult(JSON.stringify({ memories }));
  });
}

const extract = (text: string) =>
  extractMemories(userId, { sourceType: "CHAT_MESSAGE", sourceId: "msg-1", label: "chat", text });

beforeEach(async () => {
  await prisma.user.deleteMany();
  await prisma.rateLimit.deleteMany();
  aiCalls = 0;
  userId = (await prisma.user.create({ data: { email: "mem@example.test", passwordHash: "x" } }))
    .id;
  token = (await createSession(userId, "vitest")).token;
  await ensureDefaultPillars(prisma, userId);
  const other = await prisma.user.create({
    data: { email: "mem2@example.test", passwordHash: "x" },
  });
  otherToken = (await createSession(other.id, "vitest")).token;
});

afterEach(() => setFakeResponder(null));

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("extraction (FR-AIM-02..04)", () => {
  it("makes NORMAL memories ACTIVE and PERSONAL/SENSITIVE ones wait in Approvals", async () => {
    scriptMemories([
      {
        kind: "PREFERENCE",
        pillar: "CAREER",
        content: "Prefers deep work before 10 AM",
        salience: 4,
        sensitivity: "NORMAL",
      },
      {
        kind: "FACT",
        pillar: null,
        content: "His daughter starts school in June",
        salience: 3,
        sensitivity: "NORMAL",
      },
      {
        kind: "CONTEXT",
        pillar: "FINANCE",
        content: "Paying off a car loan",
        salience: 3,
        sensitivity: "NORMAL",
      },
    ]);
    expect(await extract("chat text")).toEqual({ created: 1, pending: 2, updated: 0, blocked: 0 });
    const rows = await prisma.aiMemory.findMany({ where: { userId }, orderBy: { content: "asc" } });
    expect(rows.map((r) => [r.content, r.status, r.sensitivity])).toEqual([
      ["His daughter starts school in June", "PENDING", "PERSONAL"],
      ["Paying off a car loan", "PENDING", "SENSITIVE"],
      ["Prefers deep work before 10 AM", "ACTIVE", "NORMAL"],
    ]);
    expect(rows.every((r) => r.sourceType === "CHAT_MESSAGE" && r.sourceId === "msg-1")).toBe(true);

    const approvals = await call<Array<{ kind: string; title: string; source: { link: string } }>>(
      approvalsGet,
      { query: "?type=MEMORY" },
    );
    expect(approvals.json.data.map((a) => [a.kind, a.title, a.source.link])).toEqual([
      ["MEMORY", "His daughter starts school in June", "/chat"],
      ["MEMORY", "Paying off a car loan", "/chat"],
    ]);
  });

  it("updates a near-duplicate instead of adding one, and never re-proposes a rejected one", async () => {
    scriptMemories([
      {
        kind: "PREFERENCE",
        pillar: "CAREER",
        content: "Prefers deep work before 10 AM",
        salience: 3,
        sensitivity: "NORMAL",
      },
      {
        kind: "FACT",
        pillar: null,
        content: "Supports a cricket team",
        salience: 2,
        sensitivity: "NORMAL",
      },
    ]);
    await extract("first");
    const cricket = await prisma.aiMemory.findFirstOrThrow({
      where: { userId, content: { contains: "cricket" } },
    });
    expect((await call(rejectPost, { method: "POST", params: { id: cricket.id } })).status).toBe(
      200,
    );

    scriptMemories([
      {
        kind: "PREFERENCE",
        pillar: "CAREER",
        content: "Prefers deep work before 10 am.",
        salience: 5,
        sensitivity: "NORMAL",
      },
      {
        kind: "FACT",
        pillar: "MIND",
        content: "Supports a cricket team!",
        salience: 4,
        sensitivity: "NORMAL",
      },
    ]);
    expect(await extract("second")).toEqual({ created: 0, pending: 0, updated: 1, blocked: 1 });
    const rows = await prisma.aiMemory.findMany({ where: { userId } });
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.kind === "PREFERENCE")).toMatchObject({ salience: 5 });
    expect(rows.find((r) => r.kind === "FACT")).toMatchObject({ status: "REJECTED" });
  });

  describe("a different text about an active memory (D-21)", () => {
    const lesson = (content: string, over: object = {}) => ({
      kind: "FACT",
      pillar: "CAREER",
      content,
      salience: 4,
      sensitivity: "NORMAL",
      ...over,
    });
    const OLD = "Is open to moving to another city for work next year";
    const NEW = "Is not open to moving to another city for work next year";
    interface Listed {
      id: string;
      content: string;
      status: string;
      pinned: boolean;
      history?: Array<{ id: string; content: string }>;
      replaces: { content: string } | null;
    }
    const list = async (query = "") => (await call<Listed[]>(memoriesGet, { query })).json.data;

    async function withReplacement() {
      const old = await prisma.aiMemory.create({
        data: {
          userId,
          kind: "FACT",
          content: OLD,
          status: "ACTIVE",
          sourceType: "MANUAL",
          pinned: true,
          pillarId: (await prisma.pillar.findFirstOrThrow({ where: { userId, key: "CAREER" } })).id,
        },
      });
      scriptMemories([lesson(NEW)]);
      expect(await extract("chat")).toEqual({ created: 0, pending: 1, updated: 0, blocked: 0 });
      const waiting = await prisma.aiMemory.findFirstOrThrow({
        where: { userId, status: "PENDING" },
      });
      return { old, waiting };
    }

    it("waits in Approvals as a replacement, one at a time, and the old text stays", async () => {
      const { old, waiting } = await withReplacement();
      expect(waiting).toMatchObject({ content: NEW, supersedesId: old.id, sensitivity: "NORMAL" });
      expect(await prisma.aiMemory.findUniqueOrThrow({ where: { id: old.id } })).toMatchObject({
        content: OLD,
        status: "ACTIVE",
      });
      const approvals = await call<Array<{ title: string; reason: string }>>(approvalsGet, {
        query: "?type=MEMORY",
      });
      expect(approvals.json.data).toEqual([
        expect.objectContaining({ title: NEW, reason: `Replaces: "${OLD}"` }),
      ]);

      scriptMemories([lesson(`${NEW} or later`)]);
      expect(await extract("again")).toEqual({ created: 0, pending: 0, updated: 1, blocked: 0 });
      expect(await prisma.aiMemory.count({ where: { userId } })).toBe(2);
    });

    it("approving makes the old one history: out of lists, context and search", async () => {
      const { old, waiting } = await withReplacement();
      const approved = await call(approvePost, { method: "POST", params: { id: waiting.id } });
      expect(approved.status).toBe(200);
      expect(approved.json.data).toMatchObject({ status: "ACTIVE", pinned: true });
      expect(await prisma.aiMemory.findUniqueOrThrow({ where: { id: old.id } })).toMatchObject({
        status: "SUPERSEDED",
        pinned: false,
      });

      const items = await list();
      expect(items.map((m) => m.content)).toEqual([NEW]);
      expect(items[0]!.history).toEqual([expect.objectContaining({ id: old.id, content: OLD })]);
      expect(await list("?q=moving")).toHaveLength(1);
      const text = await buildContext(userId, { feature: "chat" });
      expect(text).toContain(NEW);
      expect(text).not.toContain(OLD);
      expect((await searchMemories(userId, "moving city", 10)).map((m) => m.content)).toEqual([
        NEW,
      ]);
      // An earlier version can't be changed or brought back, by its owner or anyone else.
      const edit = { method: "PATCH", params: { id: old.id }, body: { pinned: true } };
      expect((await call(memoryPatch, edit)).status).toBe(409);
      expect((await call(memoryPatch, { ...edit, as: "other" })).status).toBe(404);

      await runMemoryUpkeep();
      expect(await prisma.aiMemory.count({ where: { userId } })).toBe(2);
      expect(
        (await call(memoryDelete, { method: "DELETE", params: { id: waiting.id } })).status,
      ).toBe(200);
      expect(await prisma.aiMemory.count({ where: { userId } })).toBe(0);
    });

    it("rejecting keeps the active memory and blocks the new text", async () => {
      const { old, waiting } = await withReplacement();
      await call(rejectPost, { method: "POST", params: { id: waiting.id } });
      expect((await list()).map((m) => [m.id, m.content, m.pinned])).toEqual([[old.id, OLD, true]]);
      expect(await extract("again")).toMatchObject({ pending: 0, blocked: 1 });
    });

    it("rejecting or deleting a second proposal leaves the current memory's history alone", async () => {
      const { old, waiting } = await withReplacement();
      const base = { userId, kind: "PREFERENCE" as const, sourceType: "CHAT_MESSAGE" as const };
      const second = (content: string) =>
        prisma.aiMemory.create({
          data: {
            ...base,
            content,
            status: "PENDING",
            supersedesId: old.id,
            expiresAt: new Date(Date.now() + 86_400_000),
          },
        });
      const [b, c] = [await second("Another wording"), await second("A third wording")];
      await call(approvePost, { method: "POST", params: { id: waiting.id } });
      await call(rejectPost, { method: "POST", params: { id: b.id } });
      await call(memoryDelete, { method: "DELETE", params: { id: c.id } });
      expect(await prisma.aiMemory.findUnique({ where: { id: old.id } })).not.toBeNull();
    });

    it("deletes one earlier version and keeps the rest linked", async () => {
      const base = { userId, kind: "FACT" as const, sourceType: "MANUAL" as const };
      const make = (content: string, status: "ACTIVE" | "SUPERSEDED", supersedesId?: string) =>
        prisma.aiMemory.create({
          data: { ...base, content, status, supersedesId: supersedesId ?? null },
        });
      const first = await make("Works in Pune", "SUPERSEDED");
      const second = await make("Works in Mumbai", "SUPERSEDED", first.id);
      await make("Works in Nashik", "ACTIVE", second.id);
      await call(memoryDelete, { method: "DELETE", params: { id: second.id } });
      expect((await list())[0]!.history?.map((h) => h.id)).toEqual([first.id]);
      await prisma.aiMemory.deleteMany({ where: { userId, status: "ACTIVE" } });
      // History without its memory is cleared by the daily upkeep.
      await runMemoryUpkeep();
      expect(await prisma.aiMemory.count({ where: { userId } })).toBe(0);
    });
  });

  it("learns nothing when the AI fails", async () => {
    setFakeResponder(() => fakeResult("not json"));
    expect(await extract("text")).toBeNull();
    expect(await prisma.aiMemory.count({ where: { userId } })).toBe(0);
  });
});

describe("journal learning (FR-AIM-02)", () => {
  const doc = (text: string) => ({
    type: "doc" as const,
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  });
  const long = "Today I planned the week and decided to keep mornings for deep work. ".repeat(4);

  it("reads the journal only when the setting is on, at most once per 30 minutes", async () => {
    scriptMemories([
      {
        kind: "PREFERENCE",
        pillar: "CAREER",
        content: "Keeps mornings for deep work",
        salience: 3,
        sensitivity: "NORMAL",
      },
    ]);
    const today = todayIst();
    await saveJournal(userId, today, { contentJson: doc(long) });
    expect(aiCalls).toBe(0);

    await prisma.user.update({ where: { id: userId }, data: { aiLearnFromJournal: true } });
    const saved = await prisma.journal.findFirstOrThrow({ where: { userId } });
    await saveJournal(userId, today, {
      contentJson: doc(`${long} More.`),
      expectedUpdatedAt: saved.updatedAt.toISOString(),
    });
    expect(aiCalls).toBe(1);
    const latest = await prisma.journal.findFirstOrThrow({ where: { userId } });
    await saveJournal(userId, today, {
      contentJson: doc(`${long} Even more.`),
      expectedUpdatedAt: latest.updatedAt.toISOString(),
    });
    expect(aiCalls).toBe(1);
    expect(await prisma.aiMemory.findFirst({ where: { userId } })).toMatchObject({
      sourceType: "JOURNAL",
      sourceId: saved.id,
      status: "ACTIVE",
    });
  });
});

describe("Memory API (API §7.16)", () => {
  it("adds, lists, edits, pins and deletes the owner's memories", async () => {
    const created = await call<{
      id: string;
      status: string;
      sourceType?: string;
      source: { type: string };
    }>(memoriesPost, {
      method: "POST",
      body: { content: "Training for a 10 km run", kind: "GOAL" },
    });
    expect(created.status).toBe(201);
    expect(created.json.data).toMatchObject({ status: "ACTIVE", source: { type: "MANUAL" } });
    const id = created.json.data.id;

    const pinned = await call<{ pinned: boolean; expiresAt: string | null }>(memoryPatch, {
      method: "PATCH",
      params: { id },
      body: { pinned: true, kind: "CONTEXT" },
    });
    expect(pinned.json.data).toMatchObject({ pinned: true, expiresAt: null });

    const list = await call<Array<{ id: string }>>(memoriesGet, { query: "?q=10%20km" });
    expect(list.json.data.map((m) => m.id)).toEqual([id]);

    expect((await call(memoryDelete, { method: "DELETE", params: { id } })).status).toBe(200);
    expect(await prisma.aiMemory.count({ where: { userId } })).toBe(0);
  });

  it("hides another user's memories and refuses to decide them", async () => {
    const mine = await prisma.aiMemory.create({
      data: {
        userId,
        kind: "FACT",
        content: "Lives in Pune",
        status: "PENDING",
        sourceType: "CHAT_MESSAGE",
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
    for (const handler of [approvePost, rejectPost]) {
      const res = await call(handler, { method: "POST", params: { id: mine.id }, as: "other" });
      expect(res.json.error?.code).toBe("NOT_FOUND");
    }
    expect(
      (
        await call(memoryPatch, {
          method: "PATCH",
          params: { id: mine.id },
          body: { pinned: true },
          as: "other",
        })
      ).status,
    ).toBe(404);
    expect((await call<unknown[]>(memoriesGet, { as: "other" })).json.data).toEqual([]);

    expect((await call(approvePost, { method: "POST", params: { id: mine.id } })).status).toBe(200);
    const again = await call(approvePost, { method: "POST", params: { id: mine.id } });
    expect(again.json.error?.code).toBe("CONFLICT");
  });
});

describe("upkeep and context", () => {
  it("expires CONTEXT memories and old proposals, and merges duplicates", async () => {
    const past = new Date(Date.now() - 1_000);
    const base = { userId, sourceType: "CHAT_MESSAGE" as const };
    await prisma.aiMemory.createMany({
      data: [
        {
          ...base,
          kind: "CONTEXT",
          content: "Moving house this month",
          status: "ACTIVE",
          expiresAt: past,
        },
        { ...base, kind: "FACT", content: "Owns a cat", status: "PENDING", expiresAt: past },
        { ...base, kind: "PREFERENCE", content: "Prefers tea", status: "ACTIVE", salience: 2 },
        {
          ...base,
          kind: "PREFERENCE",
          content: "prefers tea.",
          status: "ACTIVE",
          salience: 4,
          pinned: true,
        },
      ],
    });
    expect(await runMemoryUpkeep()).toEqual({
      memoriesExpired: 1,
      memoryProposalsExpired: 1,
      memoriesMerged: 1,
    });
    const left = await prisma.aiMemory.findMany({ where: { userId } });
    expect(left).toHaveLength(1);
    expect(left[0]).toMatchObject({ salience: 4, pinned: true });
  });

  it("never merges memories that say the opposite", async () => {
    const base = {
      userId,
      kind: "FACT" as const,
      status: "ACTIVE" as const,
      sourceType: "MANUAL" as const,
    };
    await prisma.aiMemory.createMany({
      data: [
        { ...base, content: "Is open to early group calls on work days" },
        { ...base, content: "Is not open to early group calls on work days" },
      ],
    });
    expect((await runMemoryUpkeep()).memoriesMerged).toBe(0);
  });

  it("marks only the memories it sent, and adds general ones for a pillar question", async () => {
    const career = await prisma.pillar.findFirstOrThrow({ where: { userId, key: "CAREER" } });
    const home = await prisma.pillar.findFirstOrThrow({ where: { userId, key: "HOME" } });
    const base = {
      userId,
      kind: "FACT" as const,
      status: "ACTIVE" as const,
      sourceType: "MANUAL" as const,
    };
    await prisma.aiMemory.createMany({
      data: [
        { ...base, content: "Leads a small team", pillarId: career.id },
        { ...base, content: "Prefers short answers" },
        { ...base, content: "Sleeps badly after late coffee", pinned: true },
        { ...base, content: "Waters the plants on Sunday", pillarId: home.id },
      ],
    });
    const text = await buildContext(userId, { feature: "chat", pillarKeys: ["CAREER"] });
    expect(text).toContain("Leads a small team");
    expect(text).toContain("Prefers short answers");
    // Health text without a pillar is health all the same.
    expect(text).not.toContain("Sleeps badly");
    expect(text).not.toContain("Waters the plants");
    const used = await prisma.aiMemory.findMany({ where: { userId, useCount: 1 } });
    expect(used.map((m) => m.content).sort()).toEqual([
      "Leads a small team",
      "Prefers short answers",
    ]);
  });

  it("gives the AI active memories, but health ones only to health features", async () => {
    const health = await prisma.pillar.findFirstOrThrow({ where: { userId, key: "HEALTH" } });
    const base = {
      userId,
      kind: "FACT" as const,
      status: "ACTIVE" as const,
      sourceType: "MANUAL" as const,
    };
    await prisma.aiMemory.createMany({
      data: [
        { ...base, content: "Works best in the morning", salience: 4 },
        { ...base, content: "Has a knee injury", pillarId: health.id, sensitivity: "SENSITIVE" },
        { ...base, content: "Old idea", status: "REJECTED" },
      ],
    });
    const text = await buildContext(userId, { feature: "chat" });
    expect(text).toContain("Works best in the morning (fact)");
    expect(text).not.toContain("knee");
    expect(text).not.toContain("Old idea");
    expect(
      await buildContext(userId, { feature: "profile_refresh", includeHealth: true }),
    ).toContain("Has a knee injury (fact, health)");
    expect(
      await prisma.aiMemory.findFirst({ where: { userId, content: { startsWith: "Works" } } }),
    ).toMatchObject({
      useCount: 2,
    });
  });
});
