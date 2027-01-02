import "server-only";
import type { Prisma } from "@/generated/prisma/client";

/**
 * Takes what opens `linkUrl` out of the stored day lists: a deleted decision's reminder
 * carries its title (C-07). `computedAt` moves too, so the AI wording of the list as it was
 * isn't written over this (ranking/ai.ts).
 */
export async function removeFromRankings(
  tx: Prisma.TransactionClient,
  userId: string,
  linkUrl: string,
): Promise<void> {
  const rows = await tx.dailyRanking.findMany({
    where: { userId },
    select: { id: true, items: true },
  });
  for (const row of rows) {
    const items = Array.isArray(row.items) ? (row.items as Prisma.JsonObject[]) : [];
    const kept = items.filter((item) => item.linkUrl !== linkUrl);
    if (kept.length < items.length) {
      await tx.dailyRanking.update({
        where: { id: row.id },
        data: { items: kept, computedAt: new Date() },
      });
    }
  }
}
