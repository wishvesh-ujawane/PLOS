import "server-only";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import type { AttachmentTextInput } from "@/lib/validations/attachment";
import { assertSaved, atVersion } from "@/lib/versions";
import { aiAllowedFor, ATTACHMENTS_OF_ITEM, toAttachmentDto, type AttachmentDto } from "./service";

/** The text read from one file: shown, and corrected by the owner (FR-ATT-07, API §7.6c). */
export type AttachmentState = AttachmentDto & { updatedAt: string };
export type AttachmentDetail = AttachmentState & { text: string | null };

const FILE_NOT_FOUND = "This file doesn't exist.";

async function load(userId: string, id: string) {
  const row = await prisma.attachment.findFirst({
    where: { id, userId },
    select: {
      ...ATTACHMENTS_OF_ITEM.select,
      text: true,
      updatedAt: true,
      noteId: true,
      inboxItemId: true,
    },
  });
  if (!row) throw new AppError("NOT_FOUND", FILE_NOT_FOUND);
  const hasText = row.text !== null;
  const state: AttachmentState = {
    ...toAttachmentDto(row, hasText, await aiAllowedFor(userId, row)),
    updatedAt: row.updatedAt.toISOString(),
  };
  return { state, text: row.text };
}

export async function getAttachment(userId: string, id: string): Promise<AttachmentDetail> {
  const { state, text } = await load(userId, id);
  return { ...state, text };
}

/** The same without the text, so an answer that is kept for a repeat doesn't copy it. */
export async function attachmentState(userId: string, id: string): Promise<AttachmentState> {
  return (await load(userId, id)).state;
}

export async function correctText(
  userId: string,
  id: string,
  input: AttachmentTextInput,
): Promise<AttachmentState> {
  const { state } = await load(userId, id);
  if (state.textStatus !== "DONE") {
    throw new AppError("CONFLICT", "This file has no text to correct yet.");
  }
  const { count } = await prisma.attachment.updateMany({
    where: { id, userId, ...atVersion(input.expectedUpdatedAt) },
    // Typed text is kept as it is; no longer marked as read by a machine.
    data: { text: input.text.trim() || null, textSource: null },
  });
  assertSaved(count, input.expectedUpdatedAt, "file");
  return attachmentState(userId, id);
}
