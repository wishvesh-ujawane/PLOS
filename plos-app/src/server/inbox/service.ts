import "server-only";
import type { InboxItem } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import {
  INBOX_PREVIEW_LENGTH,
  type InboxConvertInput,
  type InboxUpdateInput,
} from "@/lib/validations/inbox";
import type { NoteCreateInput } from "@/lib/validations/note";
import {
  ATTACHMENTS_OF_ITEM,
  aiAllowedFor,
  attachmentDtos,
  deleteWithFiles,
  isPictureType,
  lockFiles,
  moveToNote,
  type AttachmentDto,
} from "@/server/attachments/service";
import { madePrivateItem } from "@/server/notes/private";
import { createNote, type NoteDto } from "@/server/notes/service";
import { createProject, type ProjectDto } from "@/server/projects/service";
import { createTask, type TaskDto } from "@/server/tasks/service";
import { removeItem } from "./remove";

/**
 * Capture inbox (PRD FR-INB-01..02, API §7.6). Items are sorted into a task, a
 * project idea, Parked or deleted. Every id is looked up with the owner.
 */
const ITEM_NOT_FOUND = "This inbox item doesn't exist.";
const ALREADY_SORTED = "This item was already sorted.";
const DEFAULT_LIMIT = 50;
const FILE_COUNT = { _count: { select: { attachments: true } } } as const;

export interface InboxItemDto {
  id: string;
  /** At most the first 500 characters; `GET /api/inbox/:id` has the rest. */
  content: string;
  truncated: boolean;
  state: InboxItem["state"];
  convertedType: string | null;
  convertedId: string | null;
  attachmentCount: number;
  /** In `GET /api/inbox/:id` only. */
  attachments?: AttachmentDto[];
  createdAt: string;
  updatedAt: string;
}

function toDto(i: InboxItem, attachmentCount: number): InboxItemDto {
  return {
    id: i.id,
    // Never end on half of a two-unit character.
    content: i.content.slice(0, INBOX_PREVIEW_LENGTH).replace(/[\uD800-\uDBFF]$/, ""),
    truncated: i.content.length > INBOX_PREVIEW_LENGTH,
    state: i.state,
    convertedType: i.convertedType,
    convertedId: i.convertedId,
    attachmentCount,
    createdAt: i.createdAt.toISOString(),
    updatedAt: i.updatedAt.toISOString(),
  };
}

/** NEW (default) or PARKED items, newest first; the cursor is an opaque offset. */
export async function listInbox(
  userId: string,
  query: { state?: "NEW" | "PARKED"; cursor?: string; limit?: number },
): Promise<{ items: InboxItemDto[]; nextCursor: string | null; total: number }> {
  const state = query.state ?? "NEW";
  const limit = query.limit ?? DEFAULT_LIMIT;
  const offset = query.cursor ? Number(query.cursor) : 0;
  const where = { userId, state };
  const [rows, total] = await Promise.all([
    prisma.inboxItem.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: offset,
      take: limit + 1,
      include: FILE_COUNT,
    }),
    prisma.inboxItem.count({ where }),
  ]);
  return {
    items: rows.slice(0, limit).map((row) => toDto(row, row._count.attachments)),
    nextCursor: rows.length > limit ? String(offset + limit) : null,
    total,
  };
}

export async function captureItem(userId: string, content: string): Promise<InboxItemDto> {
  return toDto(await prisma.inboxItem.create({ data: { userId, content } }), 0);
}

/** One item with all of its text and its files. */
export async function getItem(userId: string, id: string): Promise<InboxItemDto> {
  const item = await prisma.inboxItem.findFirst({
    where: { id, userId },
    include: { attachments: ATTACHMENTS_OF_ITEM },
  });
  if (!item) throw new AppError("NOT_FOUND", ITEM_NOT_FOUND);
  // Asked only when there is a picture that could be sent to the AI.
  const aiAllowed =
    item.attachments.some((file) => isPictureType(file.contentType)) &&
    (await aiAllowedFor(userId, { inboxItemId: id }));
  const attachments = await attachmentDtos(userId, item.attachments, aiAllowed);
  return {
    ...toDto(item, attachments.length),
    content: item.content,
    truncated: false,
    attachments,
  };
}

/**
 * Imported notes go to Parked, so they don't flood the New list or its reminder.
 * A text already in the inbox is skipped, which makes a repeated import safe.
 */
export async function importItems(
  userId: string,
  items: string[],
): Promise<{ added: number; skipped: number }> {
  const unique = [...new Set(items)];
  const existing = await prisma.inboxItem.findMany({
    where: { userId, content: { in: unique } },
    select: { content: true },
  });
  const known = new Set(existing.map((e) => e.content));
  const fresh = unique.filter((content) => !known.has(content));
  await prisma.inboxItem.createMany({
    data: fresh.map((content) => ({ userId, content, state: "PARKED" as const })),
  });
  return { added: fresh.length, skipped: items.length - fresh.length };
}

async function openItem(userId: string, id: string): Promise<InboxItem> {
  const item = await prisma.inboxItem.findFirst({ where: { id, userId } });
  if (!item) throw new AppError("NOT_FOUND", ITEM_NOT_FOUND);
  if (item.state === "CONVERTED") {
    throw new AppError("CONFLICT", ALREADY_SORTED);
  }
  return item;
}

export async function updateItem(
  userId: string,
  id: string,
  input: InboxUpdateInput,
): Promise<InboxItemDto> {
  await openItem(userId, id);
  const item = await prisma.inboxItem.update({ where: { id }, data: input, include: FILE_COUNT });
  return toDto(item, item._count.attachments);
}

/** Deletes the item, its files, and what only existed because of it (C-07). */
export async function deleteItem(userId: string, id: string): Promise<null> {
  await deleteWithFiles(userId, { inboxItemId: id }, async (tx) => {
    if (!(await removeItem(tx, userId, id))) throw new AppError("NOT_FOUND", ITEM_NOT_FOUND);
  });
  return null;
}

/** The note, the item's files and the item change together, or not at all. */
async function convertToNote(
  userId: string,
  item: InboxItem,
  fields: NoteCreateInput,
): Promise<{ inboxItem: InboxItemDto; created: NoteDto }> {
  return prisma.$transaction(async (tx) => {
    // Waits for a file being attached, so none is left behind on the item.
    await lockFiles(tx, userId);
    const claimed = await tx.inboxItem.updateMany({
      where: { id: item.id, userId, state: item.state },
      data: { state: "CONVERTED", convertedType: "note" },
    });
    if (claimed.count !== 1) throw new AppError("CONFLICT", ALREADY_SORTED);
    // Sorting already made a private item from this text, so the whole of it is private too
    // (FR-LIB-05). The owner can turn the switch off afterwards.
    const isPrivate = await madePrivateItem(userId, item.id, tx);
    const note = await createNote(userId, isPrivate ? { ...fields, useWithAi: false } : fields, tx);
    const attachmentCount = await moveToNote(tx, userId, item.id, note.id);
    const updated = await tx.inboxItem.update({
      where: { id: item.id },
      data: { convertedId: note.id },
    });
    return { inboxItem: toDto(updated, 0), created: { ...note, attachmentCount } };
  });
}

/**
 * Turns an item into a task, a project or a Library item. The item is claimed first, so two
 * parallel converts create one target; if creating the target fails, the
 * item goes back to its previous state.
 */
export async function convertItem(
  userId: string,
  id: string,
  input: InboxConvertInput,
): Promise<{ inboxItem: InboxItemDto; created: TaskDto | ProjectDto | NoteDto }> {
  const item = await openItem(userId, id);
  if (input.to === "NOTE") return convertToNote(userId, item, input.fields);
  // A task or project can't hold it all, and a converted item leaves the lists.
  if (item.content.length > INBOX_PREVIEW_LENGTH) {
    throw new AppError("CONFLICT", "A long note can't be turned into one task or project.");
  }
  const convertedType = input.to === "TASK" ? "task" : "project";
  const claimed = await prisma.$transaction(async (tx) => {
    // Waits for a file being attached, which would otherwise arrive on a converted item.
    await lockFiles(tx, userId);
    // A task or project can't show files, and the item leaves the lists: they'd be lost to view.
    if (await tx.attachment.count({ where: { userId, inboxItemId: id } })) {
      throw new AppError("CONFLICT", "This item has files. Move it to the Library to keep them.");
    }
    return tx.inboxItem.updateMany({
      where: { id, userId, state: item.state },
      data: { state: "CONVERTED", convertedType },
    });
  });
  if (claimed.count !== 1) {
    throw new AppError("CONFLICT", ALREADY_SORTED);
  }
  let created: TaskDto | ProjectDto;
  try {
    created =
      input.to === "TASK"
        ? await createTask(userId, input.fields)
        : await createProject(userId, input.fields);
  } catch (err) {
    await prisma.inboxItem.update({
      where: { id },
      data: { state: item.state, convertedType: null },
    });
    throw err;
  }
  const updated = await prisma.inboxItem.update({
    where: { id },
    data: { convertedId: created.id },
    include: FILE_COUNT,
  });
  return { inboxItem: toDto(updated, updated._count.attachments), created };
}
