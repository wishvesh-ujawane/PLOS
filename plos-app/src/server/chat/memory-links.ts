import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";

/**
 * Which memories chat replies were given (`chat_messages.memory_ids`, FR-MEM-04).
 * Every query carries the owner's id.
 */
const RECENT_CHATS = 5;

export interface MemoryChat {
  id: string;
  title: string;
  /** The latest reply in this chat that used the memory. */
  usedAt: string;
}

/** The last chats whose replies were given this memory, newest first. */
export async function chatsThatUsedMemory(userId: string, memoryId: string): Promise<MemoryChat[]> {
  const rows = await prisma.chatMessage.findMany({
    where: { userId, memoryIds: { has: memoryId } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    distinct: ["sessionId"],
    take: RECENT_CHATS,
    select: { createdAt: true, session: { select: { id: true, title: true } } },
  });
  return rows.map((r) => ({ ...r.session, usedAt: r.createdAt.toISOString() }));
}

/** Takes deleted memories out of the owner's replies, in the transaction that deletes them. */
export async function forgetMemoriesInChats(
  tx: Prisma.TransactionClient,
  userId: string,
  memoryIds: string[],
): Promise<void> {
  for (const id of memoryIds) {
    // Raw SQL: Prisma can't take one element out of an array column, and reading and
    // rewriting every reply that used a much-used memory would outlast the transaction.
    await tx.$executeRaw`
      UPDATE chat_messages SET memory_ids = array_remove(memory_ids, ${id})
      WHERE user_id = ${userId} AND ${id} = ANY(memory_ids)`;
  }
}
