import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { POST as convertPost } from "@/app/api/inbox/[id]/convert/route";
import {
  DELETE as noteDelete,
  GET as noteGet,
  PATCH as notePatch,
} from "@/app/api/notes/[id]/route";
import { GET as notesGet, POST as notesPost } from "@/app/api/notes/route";
import { GET as searchGet } from "@/app/api/search/route";
import { prisma } from "@/lib/db";
import { createSession } from "@/server/auth/session";

/** The Library (PRD FR-LIB-01..05, API §7.6b). */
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
  opts: { method?: string; body?: unknown; id?: string; as?: "other" } = {},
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
    opts.id ? { params: Promise.resolve({ id: opts.id }) } : undefined,
  );
  return {
    status: res.status,
    json: (await res.json()) as { data: T; error?: { fields?: Record<string, string> } },
  };
}

interface Note {
  id: string;
  kind: string;
  title: string;
  body: string;
  truncated: boolean;
  reasoning: string | null;
  reviewOn: string | null;
  useWithAi: boolean;
  updatedAt: string;
}

const add = async (body: Record<string, unknown>) => {
  const res = await call<Note>(notesPost, "/api/notes", { method: "POST", body });
  expect(res.status).toBe(201);
  return res.json.data;
};
const list = async (query = "", as?: "other") =>
  (await call<{ items: Note[] }>(notesGet, `/api/notes${query}`, as ? { as } : {})).json.data.items;

beforeEach(async () => {
  await prisma.user.deleteMany();
  userId = (await prisma.user.create({ data: { email: "lib@example.test", passwordHash: "x" } }))
    .id;
  token = (await createSession(userId, "vitest")).token;
  const other = await prisma.user.create({
    data: { email: "lib2@example.test", passwordHash: "x" },
  });
  otherToken = (await createSession(other.id, "vitest")).token;
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("library", () => {
  it("keeps decision fields for decisions only", async () => {
    const decision = await add({
      kind: "DECISION",
      title: "Rent, not buy",
      reasoning: "Flexibility",
      reviewOn: "2027-06-01",
    });
    expect(decision).toMatchObject({
      reasoning: "Flexibility",
      reviewOn: "2027-06-01",
      useWithAi: true,
    });

    const changed = await call<Note>(notePatch, "/x", {
      method: "PATCH",
      id: decision.id,
      body: { kind: "NOTE", useWithAi: false },
    });
    expect(changed.json.data).toMatchObject({ reasoning: null, reviewOn: null, useWithAi: false });
  });

  it("lists previews, filtered by kind and words, and serves the whole text", async () => {
    const long = await add({ title: "Long one", body: `${"a ".repeat(300)}zebra` });
    await add({ kind: "RESOURCE", title: "A link", url: "https://example.test/x" });

    expect((await list("?kind=RESOURCE")).map((n) => n.title)).toEqual(["A link"]);
    const [found] = await list("?q=zebra");
    expect(found).toMatchObject({ id: long.id, truncated: true });
    expect(found!.body).toHaveLength(300);
    const full = await call<Note>(noteGet, "/x", { id: long.id });
    expect(full.json.data.body.endsWith("zebra")).toBe(true);

    const hits = await call<Array<{ type: string; id: string }>>(searchGet, "/api/search?q=zebra");
    expect(hits.json.data).toEqual([expect.objectContaining({ type: "note", id: long.id })]);
  });

  it("is private to its owner and refuses a stale edit", async () => {
    const note = await add({ title: "Mine" });
    expect(await list("", "other")).toEqual([]);
    for (const [handler, method, body] of [
      [noteGet, "GET", undefined],
      [notePatch, "PATCH", { title: "Theirs" }],
      [noteDelete, "DELETE", undefined],
    ] as const) {
      const res = await call(handler, "/x", { method, body, id: note.id, as: "other" });
      expect(res.status).toBe(404);
    }

    const stale = await call(notePatch, "/x", {
      method: "PATCH",
      id: note.id,
      body: { title: "New", expectedUpdatedAt: "2020-01-01T00:00:00.000Z" },
    });
    expect(stale.status).toBe(409);
    expect((await call(noteDelete, "/x", { method: "DELETE", id: note.id })).status).toBe(200);
    expect(await list()).toEqual([]);
  });

  it("refuses a missing title and a link that isn't a web address", async () => {
    const res = await call(notesPost, "/api/notes", {
      method: "POST",
      body: { title: " ", url: "javascript:alert(1)" },
    });
    expect(res.status).toBe(422);
    expect(Object.keys(res.json.error!.fields!).sort()).toEqual(["title", "url"]);
  });

  it("takes an Inbox item, even a long one, and marks it sorted", async () => {
    const content = `Idea\n${"detail ".repeat(200)}`;
    const item = await prisma.inboxItem.create({ data: { userId, content } });
    const res = await call<{ inboxItem: { state: string; convertedType: string }; created: Note }>(
      convertPost,
      "/x",
      {
        method: "POST",
        id: item.id,
        body: { to: "NOTE", fields: { title: "Idea", body: content } },
      },
    );
    expect(res.status).toBe(200);
    expect(res.json.data.inboxItem).toMatchObject({ state: "CONVERTED", convertedType: "note" });
    // The answer is a preview; the item has the text word for word.
    expect(res.json.data.created).toMatchObject({ truncated: true });
    const saved = await call<Note>(noteGet, "/x", { id: res.json.data.created.id });
    expect(saved.json.data.body).toBe(content);
  });

  it("adds a very long item once when the same request is sent again (API §3.6)", async () => {
    // Three bytes a letter: the whole text would be too large to keep an answer for.
    const body = { title: "Long", body: "क".repeat(100_000) };
    const send = () =>
      notesPost(
        new NextRequest(`${ORIGIN}/api/notes`, {
          method: "POST",
          headers: {
            origin: ORIGIN,
            cookie: `plos_session=${token}`,
            "content-type": "application/json",
            "idempotency-key": "made-up-key-1",
          },
          body: JSON.stringify(body),
        }),
      );
    const first = await send();
    const again = await send();
    expect([first.status, again.status]).toEqual([201, 201]);
    expect(await again.json()).toEqual(await first.json());
    expect(await prisma.note.count({ where: { userId } })).toBe(1);
  });
});
