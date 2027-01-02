import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";

/** FR-LIB-05: a text that a private Library item was made from stays away from the AI too. */
export async function madePrivateItem(
  userId: string,
  inboxItemId: string,
  db: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<boolean> {
  const made = await db.aiAction.findMany({
    where: { userId, sourceType: "INBOX", sourceId: inboxItemId, targetType: "note" },
    select: { targetId: true },
  });
  if (made.length === 0) return false;
  const ids = made.flatMap((a) => a.targetId ?? []);
  return (await db.note.count({ where: { userId, id: { in: ids }, useWithAi: false } })) > 0;
}
