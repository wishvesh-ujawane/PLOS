import { NextRequest, type NextResponse } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as readTextPost } from "@/app/api/attachments/[id]/read-text/route";
import {
  DELETE as attachmentDelete,
  GET as attachmentGet,
  PATCH as attachmentPatch,
} from "@/app/api/attachments/[id]/route";
import { GET as attachmentLink } from "@/app/api/attachments/[id]/url/route";
import { POST as attachPost } from "@/app/api/attachments/route";
import { POST as convertPost } from "@/app/api/inbox/[id]/convert/route";
import { DELETE as itemDelete, GET as itemGet } from "@/app/api/inbox/[id]/route";
import { GET as inboxGet, POST as inboxPost } from "@/app/api/inbox/route";
import { DELETE as noteDelete, GET as noteGet } from "@/app/api/notes/[id]/route";
import { GET as notesGet, POST as notesPost } from "@/app/api/notes/route";
import { GET as searchGet } from "@/app/api/search/route";
import { POST as uploadSign } from "@/app/api/uploads/sign/route";
import type { AttachmentType } from "@/lib/validations/attachment";
import { prisma } from "@/lib/db";
import { fakeResult, setFakeResponder } from "@/server/ai/providers/fake";
import { readUnreadPdfs } from "@/server/attachments/pdf-text";
import { removeUnusedFiles } from "@/server/attachments/service";
import { createSession } from "@/server/auth/session";
import { exportData } from "@/server/data/export";
import { restoreData } from "@/server/data/restore";
import { ensureDefaultPillars } from "@/server/pillars/defaults";
import { makePdf } from "../support/pdf";

/** Story B-01: photos and PDFs on Inbox and Library items (PRD FR-ATT-01..04, API §7.6c). */
const storage = vi.hoisted(() => ({
  configured: true,
  objects: new Map<string, { type: AttachmentType | null; sizeBytes: number }>(),
  /** The bytes of an object, for the tests that read its text. */
  bytes: new Map<string, Uint8Array>(),
  removed: [] as string[],
  /** What the folder list answers; null is a list that couldn't be read completely. */
  listed: new Map<string, Array<{ path: string; changedAt: number | null }> | null>(),
}));

// Without Storage settings (as in tests) the real functions answer STORAGE_FAILED.
vi.mock("@/server/storage", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/server/storage")>();
  return {
    storageConfigured: () => storage.configured,
    signUpload: async (path: string) =>
      storage.configured
        ? {
            uploadUrl: `https://storage.test/upload/${path}?token=t`,
            expiresAt: new Date(Date.now() + 60_000).toISOString(),
          }
        : real.signUpload(path),
    signRead: async (path: string) =>
      storage.configured ? `https://storage.test/read/${path}?token=t` : null,
    inspectFile: async (path: string) =>
      storage.configured ? (storage.objects.get(path) ?? null) : real.inspectFile(path),
    // Without bytes the object counts as missing: its text stays unread.
    downloadFile: async (path: string) => storage.bytes.get(path)?.slice() ?? null,
    removeObjects: async (paths: string[]) => {
      storage.removed.push(...paths);
      for (const p of paths) storage.objects.delete(p);
    },
    listFiles: async (folder: string) =>
      storage.listed.has(folder) ? storage.listed.get(folder)! : [],
  };
});

const ORIGIN = "http://localhost:3000";
const MB = 1024 * 1024;
type Handler = (
  req: NextRequest,
  ctx?: { params: Promise<Record<string, string>> },
) => Promise<NextResponse>;

let userId = "";
let otherId = "";
let token = "";
let otherToken = "";
let sessionId = "";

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
      error?: { code: string; message: string; fields?: Record<string, string> };
    },
  };
}

interface FileInfo {
  id: string;
  name: string;
  contentType: string;
  sizeBytes: number;
}
interface Item {
  id: string;
  state: string;
  attachmentCount: number;
  attachments?: FileInfo[];
}

type Parent = { inboxItemId: string } | { noteId: string };

async function signed(contentType = "application/pdf") {
  const res = await call<{ path: string; uploadUrl: string }>(uploadSign, {
    method: "POST",
    body: { kind: "ATTACHMENT", contentType, sizeBytes: 1000 },
  });
  expect(res.status).toBe(200);
  return res.json.data.path;
}

/** Signs, "uploads" and attaches one file. */
async function attach(
  parent: Parent,
  file: { type: AttachmentType | null; sizeBytes: number } = {
    type: "application/pdf",
    sizeBytes: 1000,
  },
  name = "paper.pdf",
) {
  const path = await signed();
  storage.objects.set(path, file);
  const res = await call<FileInfo>(attachPost, { method: "POST", body: { path, name, ...parent } });
  return { ...res, path };
}

const newItem = async (content = "Rent papers") =>
  (await call<Item>(inboxPost, { method: "POST", body: { content } })).json.data.id;

const newNote = async () =>
  (await call<{ id: string }>(notesPost, { method: "POST", body: { title: "Papers" } })).json.data
    .id;

beforeEach(async () => {
  storage.configured = true;
  storage.objects.clear();
  storage.bytes.clear();
  storage.listed.clear();
  storage.removed.length = 0;
  await prisma.user.deleteMany();
  await prisma.rateLimit.deleteMany();
  userId = (await prisma.user.create({ data: { email: "files@example.test", passwordHash: "x" } }))
    .id;
  ({ token, sessionId } = await createSession(userId, "vitest"));
  otherId = (
    await prisma.user.create({ data: { email: "files2@example.test", passwordHash: "x" } })
  ).id;
  otherToken = (await createSession(otherId, "vitest")).token;
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("attaching", () => {
  it("keeps a PDF and a photo with an Inbox and a Library item, and opens them", async () => {
    const itemId = await newItem();
    const noteId = await newNote();
    const pdf = await attach({ inboxItemId: itemId });
    expect(pdf.status).toBe(201);
    expect(pdf.path).toMatch(new RegExp(`^${userId}/files/[0-9a-f-]{36}$`));
    expect(pdf.json.data).toEqual({
      id: expect.any(String),
      name: "paper.pdf",
      contentType: "application/pdf",
      sizeBytes: 1000,
      textStatus: "NONE",
      textSource: null,
      textPartial: false,
      hasText: false,
      canReadText: false,
    });
    const photo = await attach({ noteId }, { type: "image/jpeg", sizeBytes: 2000 }, "Me.jpg");
    expect(photo.status).toBe(201);

    const item = await call<Item>(itemGet, { params: { id: itemId } });
    expect(item.json.data).toMatchObject({ attachmentCount: 1, attachments: [pdf.json.data] });
    const note = await call<Item>(noteGet, { params: { id: noteId } });
    expect(note.json.data).toMatchObject({ attachmentCount: 1, attachments: [photo.json.data] });
    const inbox = await call<Item[]>(inboxGet);
    expect(inbox.json.data.map((i) => i.attachmentCount)).toEqual([1]);
    const notes = await call<{ items: Item[] }>(notesGet);
    expect(notes.json.data.items.map((n) => n.attachmentCount)).toEqual([1]);

    const link = await call<{ url: string }>(attachmentLink, {
      params: { id: pdf.json.data.id },
    });
    expect(link.json.data.url).toBe(`https://storage.test/read/${pdf.path}?token=t`);

    // The same upload can't be attached twice, and stays.
    const again = await call(attachPost, {
      method: "POST",
      body: { path: pdf.path, name: "again.pdf", inboxItemId: itemId },
    });
    expect(again.status).toBe(409);
    expect(storage.removed).toEqual([]);
  });

  it("refuses the wrong type and size at signing and after the upload", async () => {
    const sign = (contentType: string, sizeBytes: number) =>
      call(uploadSign, { method: "POST", body: { kind: "ATTACHMENT", contentType, sizeBytes } });
    expect((await sign("application/zip", 10)).status).toBe(415);
    expect((await sign("image/png", 10 * MB + 1)).status).toBe(413);
    expect((await sign("application/pdf", 10 * MB)).status).toBe(200);

    const itemId = await newItem();
    // A program renamed to .pdf: its first bytes are neither a picture nor a PDF.
    const program = await attach({ inboxItemId: itemId }, { type: null, sizeBytes: 100 });
    expect(program.status).toBe(415);
    const photo = await attach(
      { inboxItemId: itemId },
      { type: "image/png", sizeBytes: 10 * MB + 1 },
    );
    expect(photo.status).toBe(413);
    expect(photo.json.error?.message).toContain("10 MB");
    const pdf = await attach({ inboxItemId: itemId }, { type: null, sizeBytes: 10 * MB + 1 });
    expect(pdf.status).toBe(413);
    expect(pdf.json.error?.message).toContain("10 MB");
    expect(storage.removed).toEqual([program.path, photo.path, pdf.path]);
    expect(await prisma.attachment.count()).toBe(0);

    // Signed but never uploaded.
    const path = await signed();
    const missing = await call(attachPost, {
      method: "POST",
      body: { path, name: "x.pdf", inboxItemId: itemId },
    });
    expect(missing.status).toBe(422);
    expect(missing.json.error?.fields?.path).toBeTruthy();
  });

  it("holds the 10-file limit, also when two arrive together", async () => {
    const itemId = await newItem();
    for (let i = 0; i < 9; i++) {
      expect((await attach({ inboxItemId: itemId })).status).toBe(201);
    }
    const both = await Promise.all([
      attach({ inboxItemId: itemId }),
      attach({ inboxItemId: itemId }),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 422]);
    const refused = both.find((r) => r.status === 422)!;
    expect(refused.json.error?.message).toContain("10 files");
    expect(storage.removed).toEqual([refused.path]);
    expect(await prisma.attachment.count({ where: { inboxItemId: itemId } })).toBe(10);
  });

  it("holds the 500 MB limit over all of an owner's files", async () => {
    const noteId = await newNote();
    await prisma.attachment.create({
      data: {
        userId,
        noteId,
        name: "big",
        contentType: "application/pdf",
        sizeBytes: 500 * MB - 1500,
        path: `${userId}/files/00000000-0000-4000-8000-000000000001`,
      },
    });
    const itemId = await newItem();
    expect((await attach({ inboxItemId: itemId })).status).toBe(201);
    const over = await attach({ inboxItemId: itemId });
    expect(over.status).toBe(422);
    expect(over.json.error?.message).toContain("500 MB");
  });

  it("gives 404 for another owner's item, path or file, and stores nothing", async () => {
    const itemId = await newItem();
    const noteId = await newNote();
    const mine = await attach({ inboxItemId: itemId });
    const theirPath = `${otherId}/files/00000000-0000-4000-8000-000000000002`;
    storage.objects.set(theirPath, { type: "application/pdf", sizeBytes: 100 });

    const post = (body: Record<string, unknown>, as?: "other") =>
      call(attachPost, { method: "POST", body: { name: "x", ...body }, as });
    for (const path of [theirPath, `${userId}/files/../../${otherId}/files/x`]) {
      expect((await post({ path, inboxItemId: itemId })).status).toBe(404);
    }
    const otherPath = `${otherId}/files/00000000-0000-4000-8000-000000000003`;
    storage.objects.set(otherPath, { type: "application/pdf", sizeBytes: 100 });
    expect((await post({ path: otherPath, inboxItemId: itemId }, "other")).status).toBe(404);
    expect((await post({ path: otherPath, noteId }, "other")).status).toBe(404);

    const params = { id: mine.json.data.id };
    expect((await call(attachmentLink, { params, as: "other" })).status).toBe(404);
    expect((await call(attachmentDelete, { method: "DELETE", params, as: "other" })).status).toBe(
      404,
    );
    expect(await prisma.attachment.count()).toBe(1);
    expect(storage.removed).toEqual([]);
  });

  it("the database CHECKs one parent and the owner's folder", async () => {
    const itemId = await newItem();
    const noteId = await newNote();
    const row = {
      userId,
      name: "x",
      contentType: "application/pdf",
      sizeBytes: 1,
      path: `${userId}/files/00000000-0000-4000-8000-000000000004`,
    };
    await expect(
      prisma.attachment.create({ data: { ...row, inboxItemId: itemId, noteId } }),
    ).rejects.toThrow(/attachments_one_parent_check/);
    await expect(prisma.attachment.create({ data: row })).rejects.toThrow(
      /attachments_one_parent_check/,
    );
    await expect(
      prisma.attachment.create({ data: { ...row, noteId, path: `${otherId}/files/x` } }),
    ).rejects.toThrow(/attachments_path_check/);
  });
});

describe("with the item", () => {
  it("moves the files to the Library, and keeps them on the item if that fails", async () => {
    const itemId = await newItem();
    const file = await attach({ inboxItemId: itemId });
    await ensureDefaultPillars(prisma, otherId);
    const theirPillar = await prisma.pillar.findFirstOrThrow({ where: { userId: otherId } });
    const convert = (fields: Record<string, unknown>) =>
      call<{ inboxItem: Item; created: Item }>(convertPost, {
        method: "POST",
        params: { id: itemId },
        body: { to: "NOTE", fields },
      });

    // Fails after the item was claimed: everything rolls back.
    expect((await convert({ title: "Rent", pillarId: theirPillar.id })).status).toBe(404);
    const kept = await call<Item>(itemGet, { params: { id: itemId } });
    expect(kept.json.data).toMatchObject({ state: "NEW", attachments: [file.json.data] });

    const done = await convert({ title: "Rent" });
    expect(done.status).toBe(200);
    expect(done.json.data.created.attachmentCount).toBe(1);
    expect(done.json.data.inboxItem.attachmentCount).toBe(0);
    const note = await call<Item>(noteGet, { params: { id: done.json.data.created.id } });
    expect(note.json.data.attachments).toEqual([file.json.data]);

    // A converted item takes no more files, and deleting it leaves the note's alone.
    expect((await attach({ inboxItemId: itemId })).status).toBe(409);
    await call(itemDelete, { method: "DELETE", params: { id: itemId } });
    expect(storage.removed).toEqual([]);
  });

  it("doesn't turn an item with files into a task, which couldn't show them", async () => {
    const itemId = await newItem();
    await attach({ inboxItemId: itemId });
    const refused = await call(convertPost, {
      method: "POST",
      params: { id: itemId },
      body: { to: "TASK", fields: { title: "Pay it" } },
    });
    expect(refused.status).toBe(409);
    const kept = await call<Item>(itemGet, { params: { id: itemId } });
    expect(kept.json.data).toMatchObject({ state: "NEW", attachmentCount: 1 });
    expect(await prisma.task.count({ where: { userId } })).toBe(0);
  });

  it("removes the files with a file, an item or a Library item", async () => {
    const itemId = await newItem();
    const noteId = await newNote();
    const alone = await attach({ inboxItemId: itemId });
    const onItem = await attach({ inboxItemId: itemId });
    const onNote = await attach({ noteId });

    const del = await call(attachmentDelete, {
      method: "DELETE",
      params: { id: alone.json.data.id },
    });
    expect(del.status).toBe(200);
    expect(storage.removed).toEqual([alone.path]);
    await call(itemDelete, { method: "DELETE", params: { id: itemId } });
    await call(noteDelete, { method: "DELETE", params: { id: noteId } });
    expect(storage.removed).toEqual([alone.path, onItem.path, onNote.path]);
    expect(await prisma.attachment.count()).toBe(0);
  });
});

describe("daily clean-up", () => {
  const HOUR = 60 * 60 * 1000;

  it("removes only old files without a record, and nothing when the list is incomplete", async () => {
    const itemId = await newItem();
    const kept = await attach({ inboxItemId: itemId });
    const now = new Date();
    const old = now.getTime() - 25 * HOUR;
    const unused = `${userId}/files/never-attached`;
    storage.listed.set(`${userId}/files`, [
      { path: kept.path, changedAt: old },
      { path: unused, changedAt: old },
      { path: `${userId}/files/just-uploaded`, changedAt: now.getTime() - 23 * HOUR },
      { path: `${userId}/files/undated`, changedAt: null },
      { path: `${userId}/vision/picture`, changedAt: old },
    ]);
    storage.listed.set(`${otherId}/files`, null);

    expect(await removeUnusedFiles(now)).toBe(1);
    expect(storage.removed).toEqual([unused]);
  });
});

describe("export and restore", () => {
  it("lists the files, and restores only those in the owner's own folder", async () => {
    const itemId = await newItem();
    const file = await attach({ inboxItemId: itemId });
    const backup = await exportData(userId);
    expect(backup.tables.attachments).toMatchObject([{ path: file.path, name: "paper.pdf" }]);

    const row = backup.tables.attachments![0]!;
    backup.tables.attachments!.push({
      ...row,
      id: "foreign-file",
      path: `${otherId}/files/00000000-0000-4000-8000-000000000005`,
    });
    const restored = await restoreData(
      userId,
      sessionId,
      new TextEncoder().encode(JSON.stringify(backup)),
      "RESTORE",
    );
    expect(restored.restoredCounts.attachments).toBe(1);
    expect(await prisma.attachment.findMany()).toMatchObject([{ path: file.path, userId }]);
  });
});

describe("text in files (FR-ATT-05..07)", () => {
  interface TextState {
    id: string;
    textStatus: string;
    textSource: string | null;
    textPartial: boolean;
    hasText: boolean;
    canReadText: boolean;
    text?: string | null;
    updatedAt: string;
  }
  const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

  /** Attaches a file whose bytes Storage has, so its text can be read. */
  async function keep(parent: Parent, bytes: Uint8Array, type: AttachmentType, name: string) {
    const path = await signed(type);
    storage.objects.set(path, { type, sizeBytes: bytes.length });
    storage.bytes.set(path, bytes);
    const res = await call<FileInfo>(attachPost, {
      method: "POST",
      body: { path, name, ...parent },
    });
    expect(res.status).toBe(201);
    return { id: res.json.data.id, path };
  }

  const detail = (id: string, as?: "other") =>
    call<TextState>(attachmentGet, { params: { id }, as });
  const readText = (id: string, as?: "other") =>
    call<TextState>(readTextPost, { method: "POST", params: { id }, as });
  const correct = (id: string, body: Record<string, unknown>, as?: "other") =>
    call<TextState>(attachmentPatch, { method: "PATCH", params: { id }, body, as });
  const search = async (q: string) =>
    (
      await call<Array<{ type: string; id: string; href: string; excerpt: string | null }>>(
        searchGet,
        { query: `?q=${q}` },
      )
    ).json.data;
  const libraryFind = async (q: string) =>
    (await call<{ items: Item[] }>(notesGet, { query: `?q=${q}` })).json.data.items;

  let asked = 0;
  const answer = (text: string) =>
    setFakeResponder(() => {
      asked += 1;
      return fakeResult(JSON.stringify({ text }));
    });
  beforeEach(() => {
    asked = 0;
  });
  afterEach(() => setFakeResponder(null));

  it("reads a PDF after attaching it, so search finds a word in it", async () => {
    const noteId = await newNote();
    const { id } = await keep(
      { noteId },
      makePdf(["The quokka deposit"]),
      "application/pdf",
      "lease.pdf",
    );

    const read = await detail(id);
    expect(read.json.data).toMatchObject({
      textStatus: "DONE",
      textSource: "PDF",
      textPartial: false,
      hasText: true,
    });
    expect(read.json.data.text).toContain("quokka deposit");
    const note = await call<{ attachments: TextState[] }>(noteGet, { params: { id: noteId } });
    expect(note.json.data.attachments[0]).toMatchObject({ hasText: true });
    expect(note.json.data.attachments[0]).not.toHaveProperty("text");

    const [hit] = await search("quokka");
    expect(hit).toMatchObject({ type: "file", id, href: `/library?item=${noteId}` });
    expect(hit!.excerpt).toContain("quokka");
    expect((await libraryFind("quokka")).map((n) => n.id)).toEqual([noteId]);
    expect((await detail(id, "other")).status).toBe(404);
  });

  it("keeps a file that can't be read, and marks a PDF of more than 50 pages", async () => {
    const itemId = await newItem();
    const locked = await keep(
      { inboxItemId: itemId },
      makePdf(["Hidden"], { locked: true }),
      "application/pdf",
      "locked.pdf",
    );
    expect((await detail(locked.id)).json.data).toMatchObject({
      textStatus: "FAILED",
      hasText: false,
    });
    expect(storage.removed).toEqual([]);

    const long = await keep(
      { inboxItemId: itemId },
      makePdf(Array.from({ length: 51 }, (_, i) => `sheet ${i + 1}`)),
      "application/pdf",
      "long.pdf",
    );
    const read = (await detail(long.id)).json.data;
    expect(read).toMatchObject({ textStatus: "DONE", textPartial: true });
    expect(read.text).not.toContain("sheet 51");
  });

  it("reads a picture only when asked, never for a private item", async () => {
    const noteId = await newNote();
    const { id } = await keep({ noteId }, PNG, "image/png", "receipt.png");
    answer("The quokka receipt");
    expect(asked).toBe(0);
    expect((await detail(id)).json.data).toMatchObject({ textStatus: "NONE", canReadText: true });

    await prisma.note.update({ where: { id: noteId }, data: { useWithAi: false } });
    expect((await detail(id)).json.data.canReadText).toBe(false);
    const refused = await readText(id);
    expect(refused.status).toBe(409);
    expect(asked).toBe(0);
    expect((await readText(id, "other")).status).toBe(404);

    await prisma.note.update({ where: { id: noteId }, data: { useWithAi: true } });
    const read = await readText(id);
    expect(read.status).toBe(200);
    expect(read.json.data).toMatchObject({ textStatus: "DONE", textSource: "AI", hasText: true });
    expect(read.json.data).not.toHaveProperty("text");
    expect((await search("quokka")).map((r) => r.type)).toEqual(["file"]);
    // Read once; a second press doesn't replace it.
    expect((await readText(id)).status).toBe(409);
    expect(asked).toBe(1);
    const usage = await prisma.aiUsage.findMany({ where: { userId } });
    expect(usage.map((u) => u.feature)).toEqual(["attachment_read"]);
  });

  it("keeps a large phone photo, and says it's too large for AI to read", async () => {
    const noteId = await newNote();
    answer("never");
    const big = await attach({ noteId }, { type: "image/jpeg", sizeBytes: 8 * MB });
    expect(big.status).toBe(201);
    const refused = await readText(big.json.data.id);
    expect(refused.status).toBe(409);
    expect(refused.json.error?.message).toContain("too large for AI");
    expect(asked).toBe(0);
  });

  it("says when a picture has no text, and refuses a PDF", async () => {
    const itemId = await newItem();
    const photo = await keep({ inboxItemId: itemId }, PNG, "image/png", "empty.png");
    answer("  ");
    expect((await readText(photo.id)).json.data).toMatchObject({
      textStatus: "DONE",
      hasText: false,
      canReadText: true,
    });
    const pdf = await keep({ inboxItemId: itemId }, makePdf(["Text"]), "application/pdf", "a.pdf");
    expect((await readText(pdf.id)).status).toBe(409);
  });

  it("lets the owner correct the text, with a version check", async () => {
    const noteId = await newNote();
    const { id } = await keep({ noteId }, makePdf(["Wrong wrod"]), "application/pdf", "a.pdf");
    const before = (await detail(id)).json.data;

    expect((await correct(id, { text: "x" }, "other")).status).toBe(404);
    const done = await correct(id, {
      text: "Right numbat",
      expectedUpdatedAt: before.updatedAt,
    });
    expect(done.status).toBe(200);
    expect(done.json.data).toMatchObject({ textSource: null, hasText: true });
    expect((await search("numbat")).map((r) => r.id)).toEqual([id]);
    expect(await search("wrod")).toEqual([]);

    const stale = await correct(id, { text: "Older", expectedUpdatedAt: before.updatedAt });
    expect(stale.status).toBe(409);
    expect((await detail(id)).json.data.text).toBe("Right numbat");

    const photo = await keep({ noteId }, PNG, "image/png", "b.png");
    expect((await correct(photo.id, { text: "Typed" })).status).toBe(409);
  });

  it("reads PDFs nobody has read yet, and stops trying after three times", async () => {
    const noteId = await newNote();
    const lost = await keep({ noteId }, makePdf(["Numbat"]), "application/pdf", "lost.pdf");
    const missing = await attach({ noteId });
    await prisma.attachment.update({
      where: { id: lost.id },
      data: { textStatus: "NONE", textSource: null, text: null, textTries: 0 },
    });
    const later = new Date(Date.now() + 11 * 60_000);

    // Too young: the request that attached it may still be reading.
    expect(await readUnreadPdfs(new Date())).toBe(0);
    expect(await readUnreadPdfs(later)).toBe(2);
    expect((await detail(lost.id)).json.data).toMatchObject({ textStatus: "DONE" });
    const gone = missing.json.data.id;
    for (let i = 0; i < 3; i += 1) await readUnreadPdfs(later);
    expect((await detail(gone)).json.data.textStatus).toBe("FAILED");
    expect(await readUnreadPdfs(later)).toBe(0);
  });

  it("exports what was corrected, and leaves a PDF's own text to be read again", async () => {
    const noteId = await newNote();
    const { id } = await keep({ noteId }, makePdf(["Numbat"]), "application/pdf", "a.pdf");
    const restore = (file: object) =>
      restoreData(userId, sessionId, new TextEncoder().encode(JSON.stringify(file)), "RESTORE");

    // Many long PDFs would make the file too big to restore.
    const backup = await exportData(userId);
    expect(JSON.stringify(backup)).not.toContain("Numbat");
    await restore(backup);
    expect(await readUnreadPdfs(new Date(Date.now() + 3_600_000))).toBe(1);
    expect((await prisma.attachment.findFirstOrThrow()).text).toContain("Numbat");

    await prisma.attachment.update({ where: { id }, data: { text: "Mine", textSource: null } });
    await restore(await exportData(userId));
    expect((await prisma.attachment.findFirstOrThrow()).text).toBe("Mine");

    const older = Object.fromEntries(
      Object.entries(backup.tables.attachments![0]!).filter(([key]) => !key.startsWith("text")),
    );
    await restore({
      ...backup,
      schemaVersion: "202701021820_links",
      tables: { ...backup.tables, attachments: [older] },
    });
    expect(await prisma.attachment.findFirstOrThrow()).toMatchObject({
      text: null,
      textStatus: "NONE",
    });
  });
});

describe("without Storage settings", () => {
  it("refuses attaching with STORAGE_FAILED, and the rest still works", async () => {
    const itemId = await newItem();
    const file = await attach({ inboxItemId: itemId });
    storage.configured = false;

    const sign = await call(uploadSign, {
      method: "POST",
      body: { kind: "ATTACHMENT", contentType: "application/pdf", sizeBytes: 10 },
    });
    expect(sign.json.error?.code).toBe("STORAGE_FAILED");
    const post = await call(attachPost, {
      method: "POST",
      body: {
        path: `${userId}/files/00000000-0000-4000-8000-000000000006`,
        name: "x.pdf",
        inboxItemId: itemId,
      },
    });
    expect(post.status).toBe(502);
    expect(post.json.error?.code).toBe("STORAGE_FAILED");
    expect((await call(attachmentLink, { params: { id: file.json.data.id } })).status).toBe(502);

    expect((await call(itemGet, { params: { id: itemId } })).status).toBe(200);
    expect(await removeUnusedFiles(new Date())).toBe(0);
    expect((await call(itemDelete, { method: "DELETE", params: { id: itemId } })).status).toBe(200);
  });
});
