import "server-only";
import { addDays, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { IDEMPOTENCY_TTL_MS } from "@/server/auth/idempotency";
import { expirePendingActions } from "@/server/approvals/service";
import { removeUnusedFiles } from "@/server/attachments/service";
import { readUnreadPdfs } from "@/server/attachments/pdf-text";
import { expirePreviews } from "@/server/imports/service";
import { runMemoryUpkeep } from "@/server/memory/retrieval";

/** Daily upkeep: every DATABASE §16 retention rule. */
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** The longest rate-limit window in API §11 is one day. */
const RATE_LIMIT_MAX_WINDOW_MS = DAY_MS;

export async function runUpkeep(now: Date): Promise<Record<string, number>> {
  const ago = (ms: number) => new Date(now.getTime() - ms);
  const twoWeeksAgo = ago(14 * DAY_MS);

  const sessions = await prisma.session.deleteMany({ where: { expiresAt: { lt: now } } });
  const resetTokens = await prisma.passwordResetToken.deleteMany({
    where: { OR: [{ expiresAt: { lt: ago(DAY_MS) } }, { usedAt: { lt: ago(DAY_MS) } }] },
  });
  const idempotencyKeys = await prisma.idempotencyKey.deleteMany({
    where: { createdAt: { lt: ago(IDEMPOTENCY_TTL_MS) } },
  });
  const rateLimits = await prisma.rateLimit.deleteMany({
    where: { windowStart: { lt: ago(RATE_LIMIT_MAX_WINDOW_MS) } },
  });
  const yearAgo = ago(365 * DAY_MS);
  const nudges = await prisma.nudge.deleteMany({
    where: {
      OR: [
        { expiresAt: { lt: twoWeeksAgo } },
        { dismissedAt: { lt: twoWeeksAgo } },
        { actedAt: { lt: twoWeeksAgo } },
      ],
      // A decision stays due until it's reviewed, and only the decided row keeps its
      // reminder from being made again (FR-LIB-02).
      AND: [
        {
          OR: [
            { kind: { not: "decision_review" } },
            { dismissedAt: null, actedAt: null },
            { dismissedAt: { lt: yearAgo } },
            { actedAt: { lt: yearAgo } },
          ],
        },
      ],
    },
  });
  const aiActionsExpired = await expirePendingActions(now);
  const aiActionsDeleted = await prisma.aiAction.deleteMany({
    where: {
      createdAt: { lt: yearAgo },
      // Which Inbox text a Library item was made from: needed for as long as both exist, to
      // keep a private item's text from the AI (FR-LIB-05).
      OR: [{ sourceType: { not: "INBOX" } }, { targetType: null }, { targetType: { not: "note" } }],
    },
  });
  const jobRuns = await prisma.jobRun.deleteMany({
    where: { startedAt: { lt: ago(180 * DAY_MS) } },
  });
  const importPreviews = await expirePreviews(now);
  const memories = await runMemoryUpkeep(now);
  const aiUsage = await prisma.aiUsage.deleteMany({
    where: { createdAt: { lt: ago(180 * DAY_MS) } },
  });
  const notificationLogs = await prisma.notificationLog.deleteMany({
    where: { createdAt: { lt: ago(180 * DAY_MS) } },
  });
  // Calendar-day rules count IST days.
  const monthAgo = toDbDate(addDays(todayIst(now), -30));
  const rankings = await prisma.dailyRanking.deleteMany({ where: { date: { lt: monthAgo } } });
  const rankingFeedback = await prisma.rankingFeedback.deleteMany({
    where: { untilDate: { lt: monthAgo } },
  });
  // It talks to Storage, after the database rules are done.
  const pdfsRead = await readUnreadPdfs(now);
  // Last: it talks to Storage too.
  const unusedFiles = await removeUnusedFiles(now);

  return {
    sessions: sessions.count,
    resetTokens: resetTokens.count,
    idempotencyKeys: idempotencyKeys.count,
    rateLimits: rateLimits.count,
    nudges: nudges.count,
    aiActionsExpired,
    aiActionsDeleted: aiActionsDeleted.count,
    jobRuns: jobRuns.count,
    importPreviews,
    ...memories,
    aiUsage: aiUsage.count,
    notificationLogs: notificationLogs.count,
    rankings: rankings.count,
    rankingFeedback: rankingFeedback.count,
    pdfsRead,
    unusedFiles,
  };
}
