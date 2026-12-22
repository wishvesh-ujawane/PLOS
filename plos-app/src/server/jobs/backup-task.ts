import "server-only";
import { toDbDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { lastBackupAt, lastTickAt } from "./status";

/**
 * "Take a PLOS backup" as a task (owner decision 22 Dec 2026): backups stay
 * manual (AD2), so PLOS puts the reminder where the owner looks every day. One
 * task per week at most, only while the last backup is older than a week; it's
 * ticked by itself once the backup is recorded.
 */
export const BACKUP_EVERY_DAYS = 7;
const KEY_PREFIX = "backup:";
const DAY_MS = 24 * 60 * 60 * 1000;

const NOTES = `1. GitHub → Actions → Backup → Run workflow. Choose production.
2. When it finishes, download the file. GitHub deletes it after 7 days.
3. Keep it somewhere safe, away from your backup key.

PLOS ticks this task when the backup is recorded.`;

/** Daily, per owner. Returns whether a task was added. */
export async function remindToBackUp(userId: string, today: string, now: Date): Promise<boolean> {
  const since = new Date(now.getTime() - BACKUP_EVERY_DAYS * DAY_MS);
  const [tick, backup] = await Promise.all([lastTickAt(), lastBackupAt()]);
  // Without a scheduler there is no hosted site to back up (local and tests).
  if (tick === null || (backup !== null && backup > since)) return false;
  const recent = await prisma.task.findFirst({
    where: {
      userId,
      systemKey: { startsWith: KEY_PREFIX },
      OR: [{ completedAt: null }, { createdAt: { gt: since } }],
    },
    select: { id: true },
  });
  if (recent) return false;
  const { count } = await prisma.task.createMany({
    data: [
      {
        userId,
        title: "Take a PLOS backup",
        notes: NOTES,
        priority: "P2",
        dueDate: toDbDate(today),
        estimateMin: 5,
        systemKey: `${KEY_PREFIX}${today}`,
        createdAt: now,
      },
    ],
    skipDuplicates: true,
  });
  return count === 1;
}

/** A backup was recorded: its reminder is done, for every owner. */
export async function completeBackupTasks(now: Date): Promise<void> {
  await prisma.task.updateMany({
    where: { systemKey: { startsWith: KEY_PREFIX }, completedAt: null },
    data: { completedAt: now },
  });
}
