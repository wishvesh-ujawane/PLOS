import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { POST as convertRoute } from "@/app/api/inbox/[id]/convert/route";
import {
  DELETE as itemDelete,
  GET as itemGet,
  PATCH as itemPatch,
} from "@/app/api/inbox/[id]/route";
import { GET as sortGet, POST as sortPost } from "@/app/api/inbox/[id]/sort/route";
import { POST as importPost } from "@/app/api/inbox/import/route";
import { GET as inboxGet, POST as inboxPost } from "@/app/api/inbox/route";
import { prisma } from "@/lib/db";
import { createSession } from "@/server/auth/session";

/** IMPLEMENTATION-PLAN 6.4: inbox (API §7.6, PRD FR-INB-01..02). */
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
      meta?: { nextCursor: string | null; total: number };
      error?: { code: string; fields?: Record<string, string> };
    },
  };
}

interface Item {
  id: string;
  content: string;
  state: string;
  convertedType: string | null;
  convertedId: string | null;
}

const capture = async (content: string) =>
  (await call<Item>(inboxPost, "/api/inbox", { method: "POST", body: { content } })).json.data;

beforeEach(async () => {
  await prisma.user.deleteMany();
  userId = (await prisma.user.create({ data: { email: "inbox@example.test", passwordHash: "x" } }))
    .id;
  token = (await createSession(userId, "vitest")).token;
  const other = await prisma.user.create({
    data: { email: "inbox2@example.test", passwordHash: "x" },
  });
  otherToken = (await createSession(other.id, "vitest")).token;
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("inbox", () => {
  it("captures, lists newest first, parks and paginates", async () => {
    const a = await capture("  first  ");
    await capture("second");
    await capture("third");
    expect(a.content).toBe("first");
    await call(itemPatch, "/x", {
      method: "PATCH",
      body: { state: "PARKED" },
      params: { id: a.id },
    });

    const fresh = await call<Item[]>(inboxGet, "/api/inbox?limit=1");
    expect(fresh.json.data.map((i) => i.content)).toEqual(["third"]);
    expect(fresh.json.meta).toMatchObject({ total: 2, nextCursor: "1" });
    const parked = await call<Item[]>(inboxGet, "/api/inbox?state=PARKED");
    expect(parked.json.data.map((i) => i.content)).toEqual(["first"]);
  });

  it("converts to a task or a project once, keeping provenance", async () => {
    const a = await capture("Call the plumber");
    const res = await call<{ inboxItem: Item; created: { id: string; title: string } }>(
      convertRoute,
      "/x",
      {
        method: "POST",
        body: { to: "TASK", fields: { title: "Call the plumber", priority: "P2" } },
        params: { id: a.id },
      },
    );
    expect(res.status).toBe(200);
    expect(res.json.data.inboxItem).toMatchObject({ state: "CONVERTED", convertedType: "task" });
    expect(res.json.data.inboxItem.convertedId).toBe(res.json.data.created.id);
    const again = await call(convertRoute, "/x", {
      method: "POST",
      body: { to: "TASK", fields: { title: "x" } },
      params: { id: a.id },
    });
    expect(again.status).toBe(409);
    expect(await prisma.task.count({ where: { userId } })).toBe(1);

    const b = await capture("A podcast about habits");
    await call(convertRoute, "/x", {
      method: "POST",
      body: { to: "PROJECT", fields: { title: "Habits podcast" } },
      params: { id: b.id },
    });
    expect(await prisma.project.findFirst({ where: { userId } })).toMatchObject({ stage: "IDEA" });
    expect((await call<Item[]>(inboxGet, "/api/inbox")).json.data).toEqual([]);
  });

  it("keeps a long note word for word, previews it in lists and won't convert it", async () => {
    const text = `  Made-up dump\n\n${"zebra ".repeat(16_000)}end  \n`;
    const a = await capture(text);
    expect(a.content).toHaveLength(500);

    const listed = await call<Array<Item & { truncated: boolean }>>(inboxGet, "/api/inbox");
    expect(listed.json.data[0]).toMatchObject({ truncated: true, content: text.slice(0, 500) });
    const params = { id: a.id };
    expect((await call<Item>(itemGet, "/x", { params })).json.data.content).toBe(text);
    expect((await call(itemGet, "/x", { params, as: "other" })).status).toBe(404);

    const converted = await call(convertRoute, "/x", {
      method: "POST",
      body: { to: "TASK", fields: { title: "x" } },
      params,
    });
    expect(converted.status).toBe(409);
    expect(await prisma.inboxItem.findUniqueOrThrow({ where: { id: a.id } })).toMatchObject({
      state: "NEW",
      content: text,
    });
  });

  it("sorts a note into suggestions that all wait, and leaves the note alone", async () => {
    const text = "Book the campsite\nidea: A made-up podcast\nremember: Likes early starts";
    const a = await capture(text);
    const params = { id: a.id };
    const sorted = await call<Array<{ type: string }>>(sortPost, "/x", { method: "POST", params });
    expect(sorted.json.data.map((s) => s.type)).toEqual([
      "task.create",
      "idea.create",
      "memory.create",
    ]);
    expect(await prisma.task.count({ where: { userId } })).toBe(0);
    expect(await prisma.aiMemory.count({ where: { userId, status: "ACTIVE" } })).toBe(0);
    expect(await prisma.inboxItem.findUniqueOrThrow({ where: { id: a.id } })).toMatchObject({
      content: text,
      state: "NEW",
    });

    // Sorting again replaces the waiting ones instead of doubling them.
    await call(sortPost, "/x", { method: "POST", params });
    expect((await call<unknown[]>(sortGet, "/x", { params })).json.data).toHaveLength(3);
    expect((await call(sortGet, "/x", { params, as: "other" })).status).toBe(404);
    expect((await call(sortPost, "/x", { method: "POST", params, as: "other" })).status).toBe(404);
  });

  it("marks what 'Accept all' must leave for the owner to read", async () => {
    const a = await capture(
      [
        "Book the campsite",
        "Water the plants",
        "Visit the hospital",
        "Renew the insurance",
        "Clear the debt",
        "idea: A made-up podcast",
        "person: Asha Example",
        "remember: Likes early starts",
        "remember: Takes a medicine at night",
        "remember: Visits a cousin on Sundays",
      ].join("\n"),
    );
    const params = { id: a.id };
    const sorted = await call<Array<{ title: string; needsReview: boolean }>>(sortPost, "/x", {
      method: "POST",
      params,
    });
    const waiting = await call<Array<{ title: string; needsReview: boolean }>>(sortGet, "/x", {
      params,
    });
    expect(waiting.json.data).toEqual(sorted.json.data);
    expect(Object.fromEntries(waiting.json.data.map((s) => [s.title, s.needsReview]))).toEqual({
      "Book the campsite": false,
      "Water the plants": false,
      "Visit the hospital": true,
      "Renew the insurance": true,
      "Clear the debt": true,
      "A made-up podcast": false,
      "Asha Example": true,
      "Likes early starts": false,
      // SENSITIVE (health) and PERSONAL (other people), by the code rules.
      "Takes a medicine at night": true,
      "Visits a cousin on Sundays": true,
    });
  });

  it("imports notes into Parked once, for this owner only", async () => {
    await capture("already here");
    const body = { items: ["already here", "made-up note\nline two", "made-up note\nline two"] };
    const res = await call(importPost, "/x", { method: "POST", body });
    expect(res.json.data).toEqual({ added: 1, skipped: 2 });
    expect((await call(importPost, "/x", { method: "POST", body })).json.data).toEqual({
      added: 0,
      skipped: 3,
    });
    expect((await call(importPost, "/x", { method: "POST", body, as: "other" })).json.data).toEqual(
      {
        added: 2,
        skipped: 1,
      },
    );
    expect(await prisma.inboxItem.count({ where: { userId, state: "PARKED" } })).toBe(1);
  });

  it("a failed convert leaves the item where it was", async () => {
    const a = await capture("Bad link");
    const res = await call(convertRoute, "/x", {
      method: "POST",
      body: { to: "TASK", fields: { title: "x", projectId: "missing" } },
      params: { id: a.id },
    });
    expect(res.status).toBe(404);
    expect(await prisma.inboxItem.findUniqueOrThrow({ where: { id: a.id } })).toMatchObject({
      state: "NEW",
      convertedType: null,
    });
  });

  it("validates, and another user's item is 404", async () => {
    expect(
      (await call(inboxPost, "/api/inbox", { method: "POST", body: { content: " " } })).status,
    ).toBe(422);
    const a = await capture("mine");
    const params = { id: a.id };
    expect(
      (
        await call(itemPatch, "/x", {
          method: "PATCH",
          body: { state: "PARKED" },
          params,
          as: "other",
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call(convertRoute, "/x", {
          method: "POST",
          body: { to: "TASK", fields: { title: "x" } },
          params,
          as: "other",
        })
      ).status,
    ).toBe(404);
    expect((await call(itemDelete, "/x", { method: "DELETE", params, as: "other" })).status).toBe(
      404,
    );
    expect((await call(itemDelete, "/x", { method: "DELETE", params })).status).toBe(200);
  });

  it("the database keeps conversion state and type consistent", async () => {
    await expect(
      prisma.inboxItem.create({ data: { userId, content: "x", state: "CONVERTED" } }),
    ).rejects.toThrow();
    await expect(
      prisma.inboxItem.create({
        data: { userId, content: "x", convertedType: "goal", state: "CONVERTED" },
      }),
    ).rejects.toThrow();
  });
});
