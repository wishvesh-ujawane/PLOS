import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma, TextSource, TextStatus } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { runAfterResponse } from "@/lib/http";
import { logger } from "@/lib/logger";
import {
  attachmentProblem,
  IMAGE_TYPES,
  MAX_PDF_BYTES,
  type AttachmentCreateInput,
  type UploadSignInput,
} from "@/lib/validations/attachment";
import { madePrivateItem } from "@/server/notes/private";
import {
  inspectFile,
  listFiles,
  removeObjects,
  signRead,
  signUpload,
  storageConfigured,
} from "@/server/storage";
import { readPdfAttachment } from "./pdf-text";
import { filesFolder, isOwnFilePath, limitProblem, oldUploads } from "./rules";

/**
 * Photos and PDFs kept with an Inbox or Library item (PRD FR-ATT-01..04, API §7.6c).
 * The bytes live in private Storage; a file's name is never logged. Every id and path
 * is looked up with the owner.
 */
const FILE_NOT_FOUND = "This file doesn't exist.";

/** What a client needs to show a file; the link and the text are asked for when opened. */
export interface AttachmentDto {
  id: string;
  name: string;
  contentType: string;
  sizeBytes: number;
  textStatus: TextStatus;
  /** Who read the text; null before a read, and once the owner has corrected it. */
  textSource: TextSource | null;
  /** Only the first pages of a long PDF were read. */
  textPartial: boolean;
  hasText: boolean;
  /** A picture without text that may be sent to the AI to be read (FR-ATT-06). */
  canReadText: boolean;
}

/** For `include` on an Inbox or Library item; then `attachmentDtos`. Never the text. */
export const ATTACHMENTS_OF_ITEM = {
  select: {
    id: true,
    name: true,
    contentType: true,
    sizeBytes: true,
    textStatus: true,
    textSource: true,
    textPartial: true,
  },
  orderBy: [{ createdAt: "asc" }, { id: "asc" }],
} satisfies Prisma.AttachmentFindManyArgs;

type AttachmentRow = Prisma.AttachmentGetPayload<{ select: typeof ATTACHMENTS_OF_ITEM.select }>;

export const isPictureType = (type: string) => (IMAGE_TYPES as readonly string[]).includes(type);

export function toAttachmentDto(
  row: AttachmentRow,
  hasText: boolean,
  aiAllowed: boolean,
): AttachmentDto {
  const { id, name, contentType, sizeBytes, textStatus, textSource, textPartial } = row;
  return {
    id,
    name,
    contentType,
    sizeBytes,
    textStatus,
    textSource,
    textPartial,
    hasText,
    canReadText: aiAllowed && !hasText && isPictureType(contentType),
  };
}

/** An item's files as its answer shows them; `aiAllowed` is false for a private item. */
export async function attachmentDtos(
  userId: string,
  rows: AttachmentRow[],
  aiAllowed: boolean,
): Promise<AttachmentDto[]> {
  const read = rows.filter((row) => row.textStatus === "DONE").map((row) => row.id);
  const withText = read.length
    ? await prisma.attachment.findMany({
        where: { userId, id: { in: read }, text: { not: null } },
        select: { id: true },
      })
    : [];
  const ids = new Set(withText.map((row) => row.id));
  return rows.map((row) => toAttachmentDto(row, ids.has(row.id), aiAllowed));
}

/** False for a file of an item with "Don't use with AI", or of the text one was made from. */
export async function aiAllowedFor(
  userId: string,
  parent: { noteId?: string | null; inboxItemId?: string | null },
): Promise<boolean> {
  if (parent.noteId) {
    const where = { id: parent.noteId, userId, useWithAi: true };
    return (await prisma.note.count({ where })) > 0;
  }
  return !parent.inboxItemId || !(await madePrivateItem(userId, parent.inboxItemId));
}

type Db = Prisma.TransactionClient | typeof prisma;
type Parent = { inboxItemId: string } | { noteId: string };

/** A 60 s signed upload URL for a new file (API §7.4). */
export async function signAttachmentUpload(
  userId: string,
  input: UploadSignInput,
): Promise<{ uploadUrl: string; path: string; expiresAt: string }> {
  const problem = attachmentProblem(input.contentType, input.sizeBytes);
  if (problem) throw new AppError(problem.code, problem.message);
  const path = `${filesFolder(userId)}/${randomUUID()}`;
  const signed = await signUpload(path);
  return { ...signed, path };
}

/**
 * Held until the transaction ends: one change to an owner's files at a time, so the
 * limits hold when two attaches arrive together and no file is added to an item while
 * it's converted or deleted. `NO KEY` leaves inserts that only reference the user alone.
 */
export async function lockFiles(tx: Prisma.TransactionClient, userId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR NO KEY UPDATE`;
}

async function checkParent(db: Db, userId: string, parent: Parent): Promise<void> {
  if ("noteId" in parent) {
    const found = await db.note.count({ where: { id: parent.noteId, userId } });
    if (!found) throw new AppError("NOT_FOUND", "This Library item doesn't exist.");
    return;
  }
  const item = await db.inboxItem.findFirst({
    where: { id: parent.inboxItemId, userId },
    select: { state: true },
  });
  if (!item) throw new AppError("NOT_FOUND", "This inbox item doesn't exist.");
  if (item.state === "CONVERTED") {
    throw new AppError("CONFLICT", "This item was already sorted.");
  }
}

async function checkNotAttached(db: Db, userId: string, path: string): Promise<void> {
  if (await db.attachment.count({ where: { userId, path } })) {
    throw new AppError("CONFLICT", "This file is already attached.");
  }
}

/** The stored file's real type and size. A file that may never be attached is removed. */
async function checkStored(path: string): Promise<{ contentType: string; sizeBytes: number }> {
  const file = await inspectFile(path);
  if (!file) {
    const message = "The file didn't finish uploading. Try again.";
    throw new AppError("VALIDATION_FAILED", message, { fields: { path: message } });
  }
  const { type, sizeBytes } = file;
  if (sizeBytes !== null && sizeBytes > MAX_PDF_BYTES) {
    await removeObjects([path]);
    throw new AppError(
      "PAYLOAD_TOO_LARGE",
      "Use a picture of 5 MB or less, or a PDF of 10 MB or less.",
    );
  }
  if (!type) {
    await removeObjects([path]);
    throw new AppError("UNSUPPORTED_MEDIA_TYPE", "Use a JPEG, PNG or WebP picture, or a PDF.");
  }
  // Without a size the limits can't be checked.
  if (sizeBytes === null) throw new AppError("STORAGE_FAILED");
  const problem = attachmentProblem(type, sizeBytes);
  if (problem) {
    await removeObjects([path]);
    throw new AppError(problem.code, problem.message);
  }
  return { contentType: type, sizeBytes };
}

export async function attachFile(
  userId: string,
  input: AttachmentCreateInput,
): Promise<AttachmentDto> {
  const { path, name } = input;
  if (!isOwnFilePath(userId, path)) throw new AppError("NOT_FOUND", FILE_NOT_FOUND);
  // The schema lets exactly one of the two through.
  const parent: Parent = input.inboxItemId
    ? { inboxItemId: input.inboxItemId }
    : { noteId: input.noteId as string };
  await checkParent(prisma, userId, parent);
  await checkNotAttached(prisma, userId, path);
  const stored = await checkStored(path);

  const result = await prisma.$transaction(async (tx) => {
    await lockFiles(tx, userId);
    await checkParent(tx, userId, parent);
    // Again under the lock: a refusal below must never remove a file that has a record.
    await checkNotAttached(tx, userId, path);
    const onItem = await tx.attachment.count({ where: { userId, ...parent } });
    const used = await tx.attachment.aggregate({ where: { userId }, _sum: { sizeBytes: true } });
    const problem = limitProblem(onItem, used._sum.sizeBytes ?? 0, stored.sizeBytes);
    if (problem) return problem;
    return tx.attachment.create({
      data: { userId, ...parent, name, path, ...stored },
      select: ATTACHMENTS_OF_ITEM.select,
    });
  });
  if (typeof result === "string") {
    await removeObjects([path]);
    throw new AppError("VALIDATION_FAILED", result, { fields: { path: result } });
  }
  if (result.contentType === "application/pdf") {
    await runAfterResponse(() => readPdfAttachment(userId, result.id));
  }
  return toAttachmentDto(result, false, await aiAllowedFor(userId, parent));
}

async function ownedPath(userId: string, id: string): Promise<string> {
  const row = await prisma.attachment.findFirst({
    where: { id, userId },
    select: { path: true },
  });
  if (!row) throw new AppError("NOT_FOUND", FILE_NOT_FOUND);
  return row.path;
}

/** A fresh 1 h read link. */
export async function attachmentUrl(userId: string, id: string): Promise<{ url: string }> {
  const url = await signRead(await ownedPath(userId, id));
  if (!url) throw new AppError("STORAGE_FAILED", "Couldn't open the file. Try again.");
  return { url };
}

/** The record first; if removing the file fails, the daily clean-up removes it later. */
export async function deleteAttachment(userId: string, id: string): Promise<null> {
  const path = await ownedPath(userId, id);
  await prisma.attachment.deleteMany({ where: { id, userId } });
  await removeObjects([path]);
  return null;
}

/** "To Library" keeps an item's files. Call with `lockFiles` held; returns how many moved. */
export async function moveToNote(
  tx: Prisma.TransactionClient,
  userId: string,
  inboxItemId: string,
  noteId: string,
): Promise<number> {
  const { count } = await tx.attachment.updateMany({
    where: { userId, inboxItemId },
    data: { inboxItemId: null, noteId },
  });
  return count;
}

/** Deletes an item through `remove`, whose cascade takes the records, then removes its files. */
export async function deleteWithFiles(
  userId: string,
  parent: Parent,
  remove: (tx: Prisma.TransactionClient) => Promise<void>,
): Promise<void> {
  const files = await prisma.$transaction(async (tx) => {
    await lockFiles(tx, userId);
    const rows = await tx.attachment.findMany({
      where: { userId, ...parent },
      select: { path: true },
    });
    await remove(tx);
    return rows;
  });
  await removeObjects(files.map((f) => f.path));
}

/**
 * Daily: removes files older than 24 hours that no record has (uploads never attached, and
 * removals that failed). Only `<userId>/files/`, and nothing for an owner whose list can't
 * be read completely. Returns how many were asked to be removed.
 */
export async function removeUnusedFiles(now: Date): Promise<number> {
  if (!storageConfigured()) return 0;
  const users = await prisma.user.findMany({ select: { id: true } });
  let removed = 0;
  for (const { id: userId } of users) {
    const files = await listFiles(filesFolder(userId));
    if (files === null) {
      logger.warn("storage_list_failed", { outcome: "files_cleanup" });
      continue;
    }
    const old = oldUploads(userId, files, now);
    if (old.length === 0) continue;
    const rows = await prisma.attachment.findMany({
      where: { userId, path: { in: old } },
      select: { path: true },
    });
    const kept = new Set(rows.map((row) => row.path));
    const unused = old.filter((path) => !kept.has(path));
    await removeObjects(unused);
    removed += unused.length;
  }
  return removed;
}
