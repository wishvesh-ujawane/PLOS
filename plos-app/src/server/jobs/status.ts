import "server-only";
import { prisma } from "@/lib/db";

/**
 * Scheduler health (ARCHITECTURE §14, PRD §8.6): the last tick, and whether
 * ticks have stopped. Only a scheduler that was running and then went quiet
 * counts as stopped, so a setup without one yet (local, tests) shows nothing.
 */
export const TICK_STALE_MS = 30 * 60 * 1000;

export async function lastTickAt(): Promise<Date | null> {
  const row = await prisma.jobRun.findFirst({
    where: { job: "tick" },
    orderBy: { startedAt: "desc" },
    select: { startedAt: true },
  });
  return row?.startedAt ?? null;
}

export async function jobsStopped(now = new Date()): Promise<boolean> {
  const last = await lastTickAt();
  return last !== null && now.getTime() - last.getTime() > TICK_STALE_MS;
}
