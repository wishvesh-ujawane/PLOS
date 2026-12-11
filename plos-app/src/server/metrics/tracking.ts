import "server-only";
import { toDbDate } from "@/lib/dates";
import { prisma } from "@/lib/db";

/**
 * Success-criteria tracking (IMPLEMENTATION-PLAN 14.8, PRD §16): marks the
 * day's first home-page open and adds the tasks shown in Do now / Today to
 * the day's entry. Writes only when something is new, and never touches
 * `updated_at` (it isn't an owner edit).
 */
export async function recordBoardView(
  userId: string,
  date: string,
  taskIds: readonly string[],
  now = new Date(),
): Promise<void> {
  const ids = [...new Set(taskIds)];
  const updated = await prisma.$executeRaw`
    UPDATE daily_entries
    SET board_opened_at = COALESCE(board_opened_at, ${now}),
        suggested_task_ids = ARRAY(
          SELECT DISTINCT unnest(COALESCE(suggested_task_ids, '{}') || ${ids}::text[])
        )
    WHERE user_id = ${userId} AND date = ${date}::date
      AND (board_opened_at IS NULL OR NOT (COALESCE(suggested_task_ids, '{}') @> ${ids}::text[]))`;
  if (updated > 0) return;
  // No entry for the day yet (or nothing new): create it; an existing one is left alone.
  await prisma.dailyEntry.createMany({
    data: [{ userId, date: toDbDate(date), boardOpenedAt: now, suggestedTaskIds: ids }],
    skipDuplicates: true,
  });
}
