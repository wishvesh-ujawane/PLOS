import "server-only";
import type { Prisma, SourceType } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { contentKey } from "./rules";

/**
 * What stays behind when memories and proposals are deleted (C-07, ADL #73): for a deleted
 * memory its source and a hash, never its words. Every query carries the owner's id.
 */

/** Call before deleting memories, in the same transaction. */
export async function keepForgotten(
  tx: Prisma.TransactionClient,
  userId: string,
  ids: string[],
): Promise<void> {
  const rows = await tx.aiMemory.findMany({
    where: { userId, id: { in: ids } },
    select: { sourceType: true, sourceId: true, content: true },
  });
  await tx.forgottenMemory.createMany({
    // A memory typed by hand has no source the AI could propose it from.
    data: rows.flatMap(({ sourceType, sourceId, content }) =>
      sourceId ? [{ userId, sourceType, sourceId, contentHash: contentKey(content) }] : [],
    ),
    skipDuplicates: true,
  });
}

/** The `contentKey`s of the memories deleted from this source. */
export async function forgottenFrom(
  userId: string,
  source: { type: SourceType; id: string | null },
): Promise<Set<string>> {
  if (!source.id) return new Set();
  const rows = await prisma.forgottenMemory.findMany({
    where: { userId, sourceType: source.type, sourceId: source.id },
    select: { contentHash: true },
  });
  return new Set(rows.map((r) => r.contentHash));
}

/** The proposals still waiting from a source that is being deleted. */
export async function deleteWaitingMemories(
  tx: Prisma.TransactionClient,
  userId: string,
  sourceType: SourceType,
  sourceId: string,
): Promise<void> {
  await tx.aiMemory.deleteMany({ where: { userId, status: "PENDING", sourceType, sourceId } });
}
