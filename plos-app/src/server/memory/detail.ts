import "server-only";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { chatsThatUsedMemory, type MemoryChat } from "@/server/chat/memory-links";
import { activeExpiry } from "./rules";
import { activeVersion, ownedMemory, toMemoryDto, withHistory, type MemoryDto } from "./service";

/** One memory opened to be read and confirmed (FR-MEM-04, API §7.16). */
export type MemoryDetail = MemoryDto & { chats: MemoryChat[] };

/**
 * A memory with its past and the chats that used it. The id of an earlier version
 * (an old reply can hold one) answers with the memory that replaced it.
 */
export async function getMemory(userId: string, id: string): Promise<MemoryDetail> {
  const row = await prisma.aiMemory.findFirst({
    where: { id, userId },
    select: { status: true },
  });
  const current = row?.status === "SUPERSEDED" ? await activeVersion(prisma, userId, id) : null;
  const memory = await ownedMemory(userId, current?.id ?? id);
  const [[dto], chats] = await Promise.all([
    withHistory(userId, [memory]),
    chatsThatUsedMemory(userId, memory.id),
  ]);
  return { ...dto!, chats };
}

/** "Still true": checked today, and a CONTEXT memory's 90 days start over (FR-AIM-05). */
export async function confirmMemory(
  userId: string,
  id: string,
  now = new Date(),
): Promise<MemoryDto> {
  const current = await ownedMemory(userId, id);
  const { count } = await prisma.aiMemory.updateMany({
    where: { id, userId, status: "ACTIVE" },
    data: { checkedAt: now, expiresAt: activeExpiry(current.kind, current.pinned, now) },
  });
  if (count === 0) throw new AppError("CONFLICT", "Only a memory in use can be confirmed.");
  return toMemoryDto(await ownedMemory(userId, id));
}
