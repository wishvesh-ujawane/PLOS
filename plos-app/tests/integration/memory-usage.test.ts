import { NextRequest, type NextResponse } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as messagesGet } from "@/app/api/chat/sessions/[id]/messages/route";
import { POST as confirmPost } from "@/app/api/memories/[id]/confirm/route";
import { DELETE as memoryDelete, GET as memoryGet } from "@/app/api/memories/[id]/route";
import { prisma } from "@/lib/db";
import { fakeResult, setFakeResponder } from "@/server/ai/providers/fake";
import { runTool } from "@/server/ai/tools";
import { createSession } from "@/server/auth/session";
import { runTurn, startTurn } from "@/server/chat/turn";
import { ensureDefaultPillars } from "@/server/pillars/defaults";

/** C-05: what a memory was and where it was used (FR-MEM-04), fake AI provider only. */
const ORIGIN = "http://localhost:3000";
type Handler = (
  req: NextRequest,
  ctx?: { params: Promise<Record<string, string>> },
) => Promise<NextResponse>;

let userId = "";
let token = "";
let otherToken = "";

async function call<T = unknown>(handler: Handler, id: string, method = "GET", as?: "other") {
  const res = await handler(
    new NextRequest(`${ORIGIN}/api/x`, {
      method,
      headers: { origin: ORIGIN, cookie: `plos_session=${as ? otherToken : token}` },
    }),
    { params: Promise.resolve({ id }) },
  );
  return { status: res.status, json: (await res.json()) as { data: T } };
}

const memory = (content: string, over: object = {}) =>
  prisma.aiMemory.create({
    data: {
      userId,
      kind: "FACT",
      content,
      status: "ACTIVE",
      sourceType: "MANUAL",
      ...over,
    },
  });

/** One chat turn; returns the chat's id. */
async function chat(content: string): Promise<string> {
  const session = await prisma.chatSession.create({ data: { userId } });
  for await (const event of runTurn(await startTurn(userId, session.id, content))) {
    expect(event.event).not.toBe("error");
  }
  return session.id;
}

type Message = { role: string; content: string; memories: Array<{ id: string; content: string }> };
const replyIn = async (sessionId: string) =>
  (await call<Message[]>(messagesGet, sessionId)).json.data.find((m) => m.role === "ASSISTANT")!;
const storedIds = async () =>
  (await prisma.chatMessage.findFirstOrThrow({ where: { userId, role: "ASSISTANT" } })).memoryIds;

interface Detail {
  id: string;
  useCount: number;
  lastUsedAt: string | null;
  chats: Array<{ id: string; title: string }>;
  history?: Array<{ id: string; content: string; replacedAt: string }>;
}

beforeEach(async () => {
  await prisma.user.deleteMany();
  await prisma.rateLimit.deleteMany();
  userId = (await prisma.user.create({ data: { email: "use@example.test", passwordHash: "x" } }))
    .id;
  token = (await createSession(userId, "vitest")).token;
  await ensureDefaultPillars(prisma, userId);
  const other = await prisma.user.create({
    data: { email: "use2@example.test", passwordHash: "x" },
  });
  otherToken = (await createSession(other.id, "vitest")).token;
  setFakeResponder((req) => fakeResult(req.json ? '{"memories":[]}' : "Noted."));
});

afterEach(() => setFakeResponder(null));

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("where a memory was used", () => {
  it("keeps the memories with the reply, and lists the chat on the memory", async () => {
    const m = await memory("Likes early starts");
    const sessionId = await chat("Plan my day");
    expect((await replyIn(sessionId)).memories).toEqual([
      { id: m.id, content: "Likes early starts" },
    ]);
    const detail = (await call<Detail>(memoryGet, m.id)).json.data;
    expect(detail).toMatchObject({ useCount: 1, chats: [{ id: sessionId, title: "Plan my day" }] });
    expect(detail.lastUsedAt).not.toBeNull();
    expect((await call(memoryGet, m.id, "GET", "other")).status).toBe(404);
  });

  it("lists the last five chats, each once", async () => {
    const m = await memory("Likes early starts");
    const chats: string[] = [];
    for (let i = 0; i < 6; i += 1) chats.push(await chat(`Chat ${i}`));
    const detail = (await call<Detail>(memoryGet, m.id)).json.data;
    expect(detail.chats.map((c) => c.id)).toEqual(chats.slice(1).reverse());
  });

  it("keeps what the memory search found, even outside the context", async () => {
    const m = await memory("Keeps the spare key with a neighbour", { salience: 1 });
    const found: string[] = [];
    await runTool(
      userId,
      { id: "1", name: "search_memories", arguments: '{"query":"spare key"}' },
      new Date(),
      { memoryIds: found },
    );
    expect(found).toEqual([m.id]);
  });

  it("a deleted memory leaves every reply, and the reply stays", async () => {
    const kept = await memory("Likes early starts");
    const gone = await memory("Walks after lunch");
    const sessionId = await chat("Plan my day");
    expect((await replyIn(sessionId)).memories).toHaveLength(2);

    expect((await call(memoryDelete, gone.id, "DELETE", "other")).status).toBe(404);
    expect(await storedIds()).toContain(gone.id);
    expect((await call(memoryDelete, gone.id, "DELETE")).status).toBe(200);
    expect(await storedIds()).toEqual([kept.id]);
    const reply = await replyIn(sessionId);
    expect(reply.content).toBe("Noted.");
    expect(reply.memories.map((x) => x.id)).toEqual([kept.id]);
  });

  it("deleting one earlier version keeps the chain and its dates", async () => {
    const until = new Date("2026-11-01T06:00:00.000Z");
    const first = await memory("Lives in Pune", { status: "SUPERSEDED", updatedAt: until });
    const second = await memory("Lives in Thane", {
      status: "SUPERSEDED",
      supersedesId: first.id,
      updatedAt: until,
    });
    const third = await memory("Lives in Nashik", {
      status: "SUPERSEDED",
      supersedesId: second.id,
      updatedAt: until,
    });
    const now = await memory("Lives in Nagpur", { supersedesId: third.id });
    const session = await prisma.chatSession.create({ data: { userId } });
    await prisma.chatMessage.create({
      data: {
        userId,
        sessionId: session.id,
        role: "ASSISTANT",
        content: "Noted.",
        memoryIds: [second.id, now.id],
      },
    });

    // An old reply's link opens the memory that replaced the version it used.
    expect((await call<Detail>(memoryGet, first.id)).json.data.id).toBe(now.id);
    expect((await call(memoryDelete, second.id, "DELETE")).status).toBe(200);
    const detail = (await call<Detail>(memoryGet, now.id)).json.data;
    expect(detail.history?.map((h) => [h.id, h.replacedAt])).toEqual([
      [third.id, until.toISOString()],
      [first.id, until.toISOString()],
    ]);
    expect(await storedIds()).toEqual([now.id]);
  });
});

describe("still true", () => {
  it("records the check and starts a CONTEXT memory's 90 days again", async () => {
    const m = await memory("Preparing for a made-up exam", {
      kind: "CONTEXT",
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    expect((await call(confirmPost, m.id, "POST", "other")).status).toBe(404);
    const before = Date.now();
    expect((await call(confirmPost, m.id, "POST")).status).toBe(200);
    const saved = await prisma.aiMemory.findUniqueOrThrow({ where: { id: m.id } });
    expect(saved.checkedAt!.getTime()).toBeGreaterThanOrEqual(before);
    expect(saved.expiresAt!.getTime() - saved.checkedAt!.getTime()).toBe(90 * 86_400_000);
  });

  it("only works on a memory in use", async () => {
    const waiting = await memory("Made-up proposal", { status: "PENDING" });
    expect((await call(confirmPost, waiting.id, "POST")).status).toBe(409);
  });
});
