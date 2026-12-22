import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET as entryGet, PUT as entryPut } from "@/app/api/daily-entries/[date]/route";
import { GET as entriesGet } from "@/app/api/daily-entries/route";
import { GET as journalGet, PUT as journalPut } from "@/app/api/journal/[date]/route";
import { addDays, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { createSession } from "@/server/auth/session";

/** IMPLEMENTATION-PLAN 6.5: daily entries and journal (API §7.7). */
const ORIGIN = "http://localhost:3000";
type Handler = (
  req: NextRequest,
  ctx?: { params: Promise<Record<string, string>> },
) => Promise<NextResponse>;

let token = "";
let otherToken = "";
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

interface Entry {
  date: string;
  oneThing: string | null;
  oneThingDone: boolean;
  mood: number | null;
  updatedAt: string;
}

const put = (body: Record<string, unknown>, date = today, as?: "other") =>
  call<Entry>(entryPut, "/x", { method: "PUT", body, params: { date }, as });

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

beforeEach(async () => {
  await prisma.user.deleteMany();
  const user = await prisma.user.create({ data: { email: "jr@example.test", passwordHash: "x" } });
  token = (await createSession(user.id, "vitest")).token;
  const other = await prisma.user.create({
    data: { email: "jr2@example.test", passwordHash: "x" },
  });
  otherToken = (await createSession(other.id, "vitest")).token;
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("daily entries", () => {
  it("creates on first save, updates with the expected version, and 409s on a stale one", async () => {
    const first = await put({ oneThing: "Ship 6.5", mood: 4 });
    expect(first.status).toBe(200);
    expect(first.json.data).toMatchObject({ oneThing: "Ship 6.5", oneThingDone: false, mood: 4 });

    const second = await put({ oneThingDone: true, expectedUpdatedAt: first.json.data.updatedAt });
    expect(second.json.data).toMatchObject({ oneThing: "Ship 6.5", oneThingDone: true });

    const stale = await put({ did: "Old tab", expectedUpdatedAt: first.json.data.updatedAt });
    expect(stale.status).toBe(409);
    expect(stale.json.error?.code).toBe("CONFLICT");

    const read = await call<Entry>(entryGet, "/x", { params: { date: today } });
    expect(read.json.data).toMatchObject({ oneThingDone: true });
  });

  it("a save without a version fills empty fields but never replaces what's written (D-01)", async () => {
    await put({ oneThing: "Written first", mood: 4 });
    const blank = await put({ oneThing: "", did: "From a blank form" });
    expect(blank.status).toBe(409);
    expect((await put({ did: "Only a new field" })).status).toBe(200);
    const read = await call<Entry & { did: string }>(entryGet, "/x", { params: { date: today } });
    expect(read.json.data).toMatchObject({
      oneThing: "Written first",
      mood: 4,
      did: "Only a new field",
    });
  });

  it("a new One Thing starts not done", async () => {
    const first = await put({ oneThing: "A", oneThingDone: true });
    const next = await put({ oneThing: "B", expectedUpdatedAt: first.json.data.updatedAt });
    expect(next.json.data).toMatchObject({ oneThing: "B", oneThingDone: false });
  });

  it("a stale version for a day that doesn't exist yet is a conflict", async () => {
    const res = await put({ oneThing: "x", expectedUpdatedAt: new Date().toISOString() });
    expect(res.status).toBe(409);
  });

  it("validates mood/energy, refuses future days, and lists at most 31 days", async () => {
    expect((await put({ mood: 6 })).status).toBe(422);
    expect((await put({ oneThing: "x" }, addDays(today, 1))).status).toBe(422);
    await put({ oneThing: "a" }, addDays(today, -1));
    await put({ oneThing: "b" });
    const list = await call<Entry[]>(
      entriesGet,
      `/api/daily-entries?from=${addDays(today, -6)}&to=${today}`,
    );
    expect(list.json.data.map((e) => e.oneThing)).toEqual(["a", "b"]);
    const wide = await call(
      entriesGet,
      `/api/daily-entries?from=${addDays(today, -31)}&to=${today}`,
    );
    expect(wide.status).toBe(422);
  });

  it("each user sees only their own days", async () => {
    await put({ oneThing: "private" });
    const theirs = await call<Entry | null>(entryGet, "/x", {
      params: { date: today },
      as: "other",
    });
    expect(theirs.json.data).toBeNull();
    await put({ oneThing: "theirs" }, today, "other");
    const mine = await call<Entry>(entryGet, "/x", { params: { date: today } });
    expect(mine.json.data.oneThing).toBe("private");
  });
});

describe("journal", () => {
  it("stores Tiptap JSON, derives the text on the server, and guards versions", async () => {
    const first = await call<{ contentText: string; updatedAt: string }>(journalPut, "/x", {
      method: "PUT",
      body: { contentJson: doc("Long walk by the lake") },
      params: { date: today },
    });
    expect(first.status).toBe(200);
    expect(first.json.data.contentText).toBe("Long walk by the lake");

    const stale = await call(journalPut, "/x", {
      method: "PUT",
      body: { contentJson: doc("x"), expectedUpdatedAt: "2020-01-01T00:00:00.000Z" },
      params: { date: today },
    });
    expect(stale.status).toBe(409);

    const read = await call<{ contentJson: unknown }>(journalGet, "/x", {
      params: { date: today },
    });
    expect(read.json.data.contentJson).toEqual(doc("Long walk by the lake"));
  });

  it("never replaces a written day by a save that names no version (D-01)", async () => {
    const write = (text: string) =>
      call(journalPut, "/x", {
        method: "PUT",
        body: { contentJson: doc(text) },
        params: { date: today },
      });
    expect((await write("The first device's text")).status).toBe(200);
    expect((await write("x")).status).toBe(409);
    const read = await call<{ contentText: string }>(journalGet, "/x", { params: { date: today } });
    expect(read.json.data.contentText).toBe("The first device's text");
  });

  it("rejects HTML and unknown node fields", async () => {
    const html = await call(journalPut, "/x", {
      method: "PUT",
      body: { contentJson: "<p>hi</p>" },
      params: { date: today },
    });
    expect(html.status).toBe(422);
    const sneaky = await call(journalPut, "/x", {
      method: "PUT",
      body: { contentJson: { type: "doc", content: [{ type: "paragraph", html: "<b>x</b>" }] } },
      params: { date: today },
    });
    expect(sneaky.status).toBe(422);
  });

  it("the database keeps mood and energy within 1–5", async () => {
    const user = await prisma.user.findFirstOrThrow({ where: { email: "jr@example.test" } });
    await expect(
      prisma.dailyEntry.create({
        data: { userId: user.id, date: new Date("2026-01-01"), energy: 0 },
      }),
    ).rejects.toThrow();
  });
});
