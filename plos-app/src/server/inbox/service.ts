import "server-only";
import type { InboxItem } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import {
  INBOX_PREVIEW_LENGTH,
  type InboxConvertInput,
  type InboxUpdateInput,
} from "@/lib/validations/inbox";
import { createNote, type NoteDto } from "@/server/notes/service";
import { createProject, type ProjectDto } from "@/server/projects/service";
import { createTask, type TaskDto } from "@/server/tasks/service";

/**
 * Capture inbox (PRD FR-INB-01..02, API §7.6). Items are sorted into a task, a
 * project idea, Parked or deleted. Every id is looked up with the owner.
 */
const ITEM_NOT_FOUND = "This inbox item doesn't exist.";
const DEFAULT_LIMIT = 50;

export interface InboxItemDto {
  id: string;
  /** At most the first 500 characters; `GET /api/inbox/:id` has the rest. */
  content: string;
  truncated: boolean;
  state: InboxItem["state"];
  convertedType: string | null;
  convertedId: string | null;
  createdAt: string;
  updatedAt: string;
}

function toDto(i: InboxItem): InboxItemDto {
  return {
    id: i.id,
    // Never end on half of a two-unit character.
    content: i.content.slice(0, INBOX_PREVIEW_LENGTH).replace(/[\uD800-\uDBFF]$/, ""),
    truncated: i.content.length > INBOX_PREVIEW_LENGTH,
    state: i.state,
    convertedType: i.convertedType,
    convertedId: i.convertedId,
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
    }),
    prisma.inboxItem.count({ where }),
  ]);
  return {
    items: rows.slice(0, limit).map(toDto),
    nextCursor: rows.length > limit ? String(offset + limit) : null,
    total,
  };
}

export async function captureItem(userId: string, content: string): Promise<InboxItemDto> {
  return toDto(await prisma.inboxItem.create({ data: { userId, content } }));
}

/** One item with all of its text. */
export async function getItem(userId: string, id: string): Promise<InboxItemDto> {
  const item = await prisma.inboxItem.findFirst({ where: { id, userId } });
  if (!item) throw new AppError("NOT_FOUND", ITEM_NOT_FOUND);
  return { ...toDto(item), content: item.content, truncated: false };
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
    throw new AppError("CONFLICT", "This item was already sorted.");
  }
  return item;
}

export async function updateItem(
  userId: string,
  id: string,
  input: InboxUpdateInput,
): Promise<InboxItemDto> {
  await openItem(userId, id);
  return toDto(await prisma.inboxItem.update({ where: { id }, data: input }));
}

export async function deleteItem(userId: string, id: string): Promise<null> {
  const { count } = await prisma.inboxItem.deleteMany({ where: { id, userId } });
  if (count === 0) throw new AppError("NOT_FOUND", ITEM_NOT_FOUND);
  return null;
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
  // A task or project can't hold it all, and a converted item leaves the lists.
  if (input.to !== "NOTE" && item.content.length > INBOX_PREVIEW_LENGTH) {
    throw new AppError("CONFLICT", "A long note can't be turned into one task or project.");
  }
  const convertedType = { TASK: "task", PROJECT: "project", NOTE: "note" }[input.to];
  const claimed = await prisma.inboxItem.updateMany({
    where: { id, userId, state: item.state },
    data: { state: "CONVERTED", convertedType },
  });
  if (claimed.count !== 1) {
    throw new AppError("CONFLICT", "This item was already sorted.");
  }
  let created: TaskDto | ProjectDto | NoteDto;
  try {
    created =
      input.to === "TASK"
        ? await createTask(userId, input.fields)
        : input.to === "PROJECT"
          ? await createProject(userId, input.fields)
          : await createNote(userId, input.fields);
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
  });
  return { inboxItem: toDto(updated), created };
}
