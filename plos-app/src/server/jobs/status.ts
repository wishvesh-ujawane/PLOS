import "server-only";
import { prisma } from "@/lib/db";

/**
 * Scheduler and backup health (ARCHITECTURE §14, §16.5; PRD §8.6). Alerts
 * only fire once there's something to compare with: ticks that had been
 * running, or, for backups, a scheduler that runs (local and test setups
 * without one show nothing).
 */
export const TICK_STALE_MS = 30 * 60 * 1000;
export const BACKUP_STALE_MS = 35 * 24 * 60 * 60 * 1000;
const FAILURE_DAYS = 7;
const MAX_FAILURES = 20;

async function lastRunOf(job: string): Promise<Date | null> {
  const row = await prisma.jobRun.findFirst({
    where: { job, status: { not: "FAILED" } },
    orderBy: { startedAt: "desc" },
    select: { startedAt: true },
  });
  return row?.startedAt ?? null;
}

export const lastTickAt = () => lastRunOf("tick");
export const lastBackupAt = () => lastRunOf("backup");

export async function jobsStopped(now = new Date()): Promise<boolean> {
  const last = await lastTickAt();
  return last !== null && now.getTime() - last.getTime() > TICK_STALE_MS;
}

/** No backup recorded in 35 days (or ever) while the scheduler runs. */
export async function backupOverdue(now = new Date()): Promise<boolean> {
  const [tick, backup] = await Promise.all([lastTickAt(), lastBackupAt()]);
  if (tick === null) return false;
  return backup === null || now.getTime() - backup.getTime() > BACKUP_STALE_MS;
}

/** This owner's failed job runs (and global ones) in the last week, newest first. */
export async function recentFailures(
  userId: string,
  now = new Date(),
): Promise<Array<{ job: string; errorCode: string | null; at: string }>> {
  const rows = await prisma.jobRun.findMany({
    where: {
      status: "FAILED",
      startedAt: { gte: new Date(now.getTime() - FAILURE_DAYS * 24 * 60 * 60 * 1000) },
      OR: [{ userId }, { userId: null }],
    },
    orderBy: { startedAt: "desc" },
    take: MAX_FAILURES,
    select: { job: true, errorCode: true, startedAt: true },
  });
  return rows.map((r) => ({ job: r.job, errorCode: r.errorCode, at: r.startedAt.toISOString() }));
}

/** POST /api/cron/backup-recorded: one `backup:{date}` row per day (repeat-safe). */
export async function recordBackup(
  date: string,
  sizeBytes: number | undefined,
  now = new Date(),
): Promise<{ recorded: true }> {
  const counts = sizeBytes !== undefined ? { sizeBytes } : {};
  await prisma.jobRun.upsert({
    where: { key: `backup:${date}` },
    create: {
      key: `backup:${date}`,
      job: "backup",
      status: "SUCCEEDED",
      counts,
      startedAt: now,
      finishedAt: now,
    },
    update: { counts, startedAt: now, finishedAt: now, status: "SUCCEEDED" },
  });
  return { recorded: true };
}
