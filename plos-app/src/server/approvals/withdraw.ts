import "server-only";
import { Prisma, type SourceType } from "@/generated/prisma/client";
import { suggestionKey } from "@/server/inbox/sort-rules";
import { deleteWaitingMemories } from "@/server/memory/forget";
import { contentKey } from "@/server/memory/rules";

/**
 * What the AI action log keeps when a record or a source is deleted (C-07, ADL #73): the
 * rows stay, their copy of the words goes. Call in the transaction that deletes it.
 */
const NO_WORDS = {
  payload: {},
  proposedPayload: Prisma.DbNull,
  reason: null,
  undoData: Prisma.DbNull,
  undoUntil: null,
};

/**
 * For the actions that made this record. What was suggested from an Inbox item leaves a
 * hash, so sorting that item again doesn't suggest it again.
 */
export async function forgetActionTarget(
  tx: Prisma.TransactionClient,
  userId: string,
  targetType: "note" | "inbox_item",
  targetId: string,
): Promise<void> {
  const suggested = await tx.aiAction.findMany({
    where: { userId, targetType, targetId, sourceType: "INBOX", sourceId: { not: null } },
    select: { type: true, payload: true, proposedPayload: true, sourceId: true },
  });
  await tx.forgottenMemory.createMany({
    data: suggested.flatMap(({ type, payload, proposedPayload, sourceId }) =>
      // As suggested, and as the owner approved it.
      [payload, proposedPayload]
        .filter((p) => p !== null)
        .map((p) => ({
          userId,
          sourceType: "INBOX" as const,
          sourceId: sourceId!,
          contentHash: contentKey(suggestionKey(type, p)),
        })),
    ),
    skipDuplicates: true,
  });
  await tx.aiAction.updateMany({ where: { userId, targetType, targetId }, data: NO_WORDS });
}

/** Nothing from a deleted source waits for the owner; what they accepted is its own record. */
export async function withdrawSuggestions(
  tx: Prisma.TransactionClient,
  userId: string,
  sourceType: SourceType,
  sourceId: string,
  now = new Date(),
): Promise<void> {
  const from = { userId, sourceType, sourceId };
  await tx.aiAction.updateMany({
    where: { ...from, status: "PENDING" },
    data: { status: "EXPIRED", decidedBy: "SYSTEM", decidedAt: now },
  });
  await tx.aiAction.updateMany({
    where: { ...from, status: { notIn: ["APPROVED", "APPLIED"] } },
    data: NO_WORDS,
  });
  // What the AI first proposed, and why, also repeat the source.
  await tx.aiAction.updateMany({
    where: from,
    data: { proposedPayload: Prisma.DbNull, reason: null },
  });
  await deleteWaitingMemories(tx, userId, sourceType, sourceId);
}
