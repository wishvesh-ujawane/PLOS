import "server-only";
import type { Note, Prisma } from "@/generated/prisma/client";
import { fromDbDate, toDbDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { NOTE_PREVIEW_LENGTH, type NoteKind } from "@/lib/notes";
import type { NoteCreateInput, NoteUpdateInput } from "@/lib/validations/note";
import { assertSaved, atVersion } from "@/lib/versions";
import { searchWords } from "@/server/ai/search";
import {
  ATTACHMENTS_OF_ITEM,
  deleteWithFiles,
  type AttachmentDto,
} from "@/server/attachments/service";
import { removeLinks } from "@/server/links/remove";
import { matching } from "@/server/search/rules";

/**
 * The Library (PRD FR-LIB-01..05, API §7.6b): notes, decisions and resources.
 * Every id is looked up with the owner.
 */
const NOT_FOUND = "This Library item doesn't exist.";
const DEFAULT_LIMIT = 50;
const SEARCHED = ["title", "body", "url", "options", "reasoning", "expected"] as const;

export interface NoteDto {
  id: string;
  kind: NoteKind;
  title: string;
  /** In lists and in the answer to a create, long texts are cut: then `truncated` is set. */
  body: string;
  truncated: boolean;
  url: string | null;
  pillarId: string | null;
  options: string | null;
  reasoning: string | null;
  expected: string | null;
  reviewOn: string | null;
  useWithAi: boolean;
  attachmentCount: number;
  /** In `GET /api/notes/:id` and the answer to a PATCH only. */
  attachments?: AttachmentDto[];
  createdAt: string;
  updatedAt: string;
}

function toDto(n: Note, attachmentCount = 0): NoteDto {
  return {
    id: n.id,
    kind: n.kind,
    title: n.title,
    body: n.body,
    truncated: false,
    url: n.url,
    pillarId: n.pillarId,
    options: n.options,
    reasoning: n.reasoning,
    expected: n.expected,
    reviewOn: n.reviewOn ? fromDbDate(n.reviewOn) : null,
    useWithAi: n.useWithAi,
    attachmentCount,
    createdAt: n.createdAt.toISOString(),
    updatedAt: n.updatedAt.toISOString(),
  };
}

/** The start of a long text, never ending on half of a two-unit character. */
const startOf = (text: string) =>
  text.slice(0, NOTE_PREVIEW_LENGTH).replace(/[\uD800-\uDBFF]$/, "");

function toPreview(n: Note, attachmentCount = 0): NoteDto {
  return {
    ...toDto(n, attachmentCount),
    body: startOf(n.body),
    truncated: n.body.length > NOTE_PREVIEW_LENGTH,
  };
}

/**
 * The answer to a create: a list's preview with a decision's texts cut too. A repeat is
 * only answered when the first answer fits what is kept for it (64 KB, API §3.6).
 */
function toCreated(n: Note): NoteDto {
  const preview = toPreview(n);
  const cut = (text: string | null) => text && startOf(text);
  return {
    ...preview,
    truncated:
      preview.truncated ||
      [n.options, n.reasoning, n.expected].some((t) => (t?.length ?? 0) > NOTE_PREVIEW_LENGTH),
    options: cut(n.options),
    reasoning: cut(n.reasoning),
    expected: cut(n.expected),
  };
}

/** Newest change first; every word of `q` must be somewhere in the item. */
export async function listNotes(
  userId: string,
  query: { kind?: NoteKind; q?: string; cursor?: string; limit?: number },
): Promise<{ items: NoteDto[]; nextCursor: string | null }> {
  const limit = query.limit ?? DEFAULT_LIMIT;
  const offset = query.cursor ? Number(query.cursor) : 0;
  const words = searchWords(query.q ?? "");
  // Words too short or common to search for match nothing, rather than everything.
  if (query.q && words.length === 0) return { items: [], nextCursor: null };
  const rows = await prisma.note.findMany({
    where: {
      userId,
      ...(query.kind ? { kind: query.kind } : {}),
      AND: matching(words, SEARCHED),
    },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    skip: offset,
    take: limit + 1,
    include: { _count: { select: { attachments: true } } },
  });
  return {
    items: rows.slice(0, limit).map((row) => toPreview(row, row._count.attachments)),
    nextCursor: rows.length > limit ? String(offset + limit) : null,
  };
}

async function owned(userId: string, id: string): Promise<Note> {
  const note = await prisma.note.findFirst({ where: { id, userId } });
  if (!note) throw new AppError("NOT_FOUND", NOT_FOUND);
  return note;
}

/** One item with all of its text and its files. */
export async function getNote(userId: string, id: string): Promise<NoteDto> {
  const note = await prisma.note.findFirst({
    where: { id, userId },
    include: { attachments: ATTACHMENTS_OF_ITEM },
  });
  if (!note) throw new AppError("NOT_FOUND", NOT_FOUND);
  return { ...toDto(note, note.attachments.length), attachments: note.attachments };
}

type Db = Prisma.TransactionClient | typeof prisma;

async function checkPillar(db: Db, userId: string, pillarId: string | null | undefined) {
  if (!pillarId) return;
  const found = await db.pillar.count({ where: { id: pillarId, userId } });
  if (!found) throw new AppError("NOT_FOUND", "This pillar doesn't exist.");
}

/** The fields only a decision has (FR-LIB-02); other kinds keep none. */
const NO_DECISION = { options: null, reasoning: null, expected: null, reviewOn: null };

export async function createNote(
  userId: string,
  input: NoteCreateInput,
  db: Db = prisma,
): Promise<NoteDto> {
  await checkPillar(db, userId, input.pillarId);
  const { reviewOn, ...rest } = input;
  return toCreated(
    await db.note.create({
      data: {
        ...rest,
        userId,
        reviewOn: reviewOn ? toDbDate(reviewOn) : null,
        ...(input.kind === "DECISION" ? {} : NO_DECISION),
      },
    }),
  );
}

export async function updateNote(
  userId: string,
  id: string,
  input: NoteUpdateInput,
): Promise<NoteDto> {
  const current = await owned(userId, id);
  await checkPillar(prisma, userId, input.pillarId);
  const { reviewOn, expectedUpdatedAt, ...rest } = input;
  const { count } = await prisma.note.updateMany({
    where: { id, userId, ...atVersion(expectedUpdatedAt) },
    data: {
      ...rest,
      ...(reviewOn === undefined ? {} : { reviewOn: reviewOn ? toDbDate(reviewOn) : null }),
      ...((input.kind ?? current.kind) === "DECISION" ? {} : NO_DECISION),
    },
  });
  assertSaved(count, expectedUpdatedAt, "Library item");
  return getNote(userId, id);
}

/** Deletes the item and its files. */
export async function deleteNote(userId: string, id: string): Promise<null> {
  await deleteWithFiles(userId, { noteId: id }, async (tx) => {
    const { count } = await tx.note.deleteMany({ where: { id, userId } });
    if (count === 0) throw new AppError("NOT_FOUND", NOT_FOUND);
    await removeLinks(tx, userId, "note", id);
  });
  return null;
}
