import "server-only";
import type { Note, Prisma } from "@/generated/prisma/client";
import { fromDbDate, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { addReview, libraryLink, NOTE_PREVIEW_LENGTH, type NoteKind } from "@/lib/notes";
import type { NoteCreateInput, NoteReviewInput, NoteUpdateInput } from "@/lib/validations/note";
import { assertSaved, atVersion } from "@/lib/versions";
import { searchWords } from "@/server/ai/search";
import { forgetActionTarget } from "@/server/approvals/withdraw";
import {
  ATTACHMENTS_OF_ITEM,
  attachmentDtos,
  deleteWithFiles,
  type AttachmentDto,
} from "@/server/attachments/service";
import { removeItemsFiledAs } from "@/server/inbox/remove";
import { removeLinks } from "@/server/links/remove";
import { DECISION_DETECTORS } from "@/server/nudges/decision-detectors";
import { removeNudgesAbout, runNudgeDetectors } from "@/server/nudges/service";
import { removeFromRankings } from "@/server/ranking/forget";
import { matching } from "@/server/search/rules";

/**
 * The Library (PRD FR-LIB-01..05, API §7.6b): notes, decisions and resources.
 * Every id is looked up with the owner.
 */
const NOT_FOUND = "This Library item doesn't exist.";
const DEFAULT_LIMIT = 50;
const SEARCHED = ["title", "body", "url", "options", "reasoning", "expected", "outcome"] as const;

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
  /** Past reviews of a decision, newest first (format: lib/notes.ts). */
  outcome: string | null;
  reviewedAt: string | null;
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
    outcome: n.outcome,
    reviewedAt: n.reviewedAt?.toISOString() ?? null,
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
    outcome: n.outcome && startOf(n.outcome),
    truncated: [n.body, n.outcome].some((t) => (t?.length ?? 0) > NOTE_PREVIEW_LENGTH),
  };
}

/**
 * The answer to a create or a review: a list's preview with a decision's texts cut too. A
 * repeat is only answered when the first answer fits what is kept for it (64 KB, API §3.6).
 */
function toShort(n: Note, attachmentCount = 0): NoteDto {
  const preview = toPreview(n, attachmentCount);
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

/** Every word, in the item's own text or in the text of one of its files. */
const matchingWithFiles = (userId: string, words: string[]): Prisma.NoteWhereInput[] =>
  matching(words, SEARCHED).map((own, i) => ({
    OR: [
      ...own.OR,
      { attachments: { some: { userId, text: { contains: words[i]!, mode: "insensitive" } } } },
    ],
  }));

/** Newest change first; every word of `q` must be somewhere in the item or its files. */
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
      AND: matchingWithFiles(userId, words),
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
  const attachments = await attachmentDtos(userId, note.attachments, note.useWithAi);
  return { ...toDto(note, attachments.length), attachments };
}

type Db = Prisma.TransactionClient | typeof prisma;

async function checkPillar(db: Db, userId: string, pillarId: string | null | undefined) {
  if (!pillarId) return;
  const found = await db.pillar.count({ where: { id: pillarId, userId } });
  if (!found) throw new AppError("NOT_FOUND", "This pillar doesn't exist.");
}

/** The fields only a decision has (FR-LIB-02); other kinds keep none. */
const NO_DECISION = {
  options: null,
  reasoning: null,
  expected: null,
  reviewOn: null,
  outcome: null,
  reviewedAt: null,
};

/** A decision's reminder follows a change at once, not at the next hourly run. */
async function refreshReminders(userId: string, now = new Date()): Promise<void> {
  try {
    await runNudgeDetectors(userId, { detectors: DECISION_DETECTORS, now });
  } catch {
    // The change is saved; the hourly run catches up.
    logger.warn("nudge_refresh_failed", { userId, feature: "decision_review" });
  }
}

export async function createNote(
  userId: string,
  input: NoteCreateInput,
  db: Db = prisma,
): Promise<NoteDto> {
  await checkPillar(db, userId, input.pillarId);
  const { reviewOn, ...rest } = input;
  return toShort(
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
  if (current.kind === "DECISION" || input.kind === "DECISION") await refreshReminders(userId);
  return getNote(userId, id);
}

/** "Review it" (FR-LIB-02): keeps what happened and sets, or ends, the next review. */
export async function reviewNote(
  userId: string,
  id: string,
  input: NoteReviewInput,
  now = new Date(),
): Promise<NoteDto> {
  const current = await owned(userId, id);
  if (current.kind !== "DECISION") {
    throw new AppError("CONFLICT", "Only a decision can be reviewed.");
  }
  const today = todayIst(now);
  if (input.reviewOn && input.reviewOn <= today) {
    throw new AppError("VALIDATION_FAILED", undefined, {
      fields: { reviewOn: "Choose a day after today." },
    });
  }
  // Without a new date, a review also answers one that was still ahead.
  const ahead = current.reviewOn !== null && fromDbDate(current.reviewOn) > today;
  const reviewOn = input.reviewOn ? toDbDate(input.reviewOn) : ahead ? null : current.reviewOn;
  // Checked even without `expectedUpdatedAt`: two reviews at once mustn't lose one.
  const version = input.expectedUpdatedAt ?? current.updatedAt.toISOString();
  const { count } = await prisma.note.updateMany({
    where: { id, userId, ...atVersion(version) },
    data: {
      outcome: addReview(current.outcome, {
        on: today,
        sameAgain: input.sameAgain,
        text: input.outcome,
      }),
      reviewedAt: now,
      reviewOn,
    },
  });
  assertSaved(count, version, "Library item");
  await refreshReminders(userId, now);
  const saved = await prisma.note.findFirstOrThrow({
    where: { id, userId },
    include: { _count: { select: { attachments: true } } },
  });
  return toShort(saved, saved._count.attachments);
}

/** Deletes the item, its files and every other copy of its words (C-07). */
export async function deleteNote(userId: string, id: string): Promise<null> {
  await deleteWithFiles(userId, { noteId: id }, async (tx) => {
    const { count } = await tx.note.deleteMany({ where: { id, userId } });
    if (count === 0) throw new AppError("NOT_FOUND", NOT_FOUND);
    await removeLinks(tx, userId, "note", id);
    await removeItemsFiledAs(tx, userId, id);
    await forgetActionTarget(tx, userId, "note", id);
    await removeNudgesAbout(tx, userId, "note", id);
    await removeFromRankings(tx, userId, libraryLink(id));
  });
  return null;
}
