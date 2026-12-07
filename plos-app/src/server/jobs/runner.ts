import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { isAppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { JOBS, jobCountsSchema, type JobDefinition } from "./registry";
import { canRetry, jobContext, tickKey, type JobContext } from "./schedule";

/**
 * The tick (ARCHITECTURE §5.6, API §9). Every due job first claims its
 * `job_runs.key`; an existing key means another tick has it, so repeated or
 * overlapping ticks never run a job twice. A failed or crashed run is retried
 * by later ticks while it's still due, up to 3 attempts.
 */
export interface TickResult {
  ran: number;
  skipped: number;
  failed: number;
}

interface PlannedRun {
  key: string;
  job: JobDefinition;
  userId: string | null;
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

/** Claims a run key; returns the attempt number, or null when the key is taken. */
export async function claimRun(
  key: string,
  job: string,
  userId: string | null,
  now: Date,
): Promise<number | null> {
  try {
    await prisma.jobRun.create({
      data: { key, job, userId, status: "RUNNING", attempts: 1, startedAt: now },
    });
    return 1;
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
  }
  const run = await prisma.jobRun.findUnique({
    where: { key },
    select: { status: true, attempts: true, startedAt: true },
  });
  if (!run || !canRetry(run, now)) return null;
  const { count } = await prisma.jobRun.updateMany({
    where: { key, status: run.status, attempts: run.attempts, startedAt: run.startedAt },
    data: {
      status: "RUNNING",
      attempts: run.attempts + 1,
      startedAt: now,
      finishedAt: null,
      errorCode: null,
    },
  });
  return count === 1 ? run.attempts + 1 : null;
}

async function execute(plan: PlannedRun, attempt: number, ctx: JobContext): Promise<boolean> {
  try {
    const counts = jobCountsSchema.parse(
      plan.job.scope === "global"
        ? await plan.job.run(ctx)
        : await plan.job.run(ctx, plan.userId as string),
    );
    await prisma.jobRun.update({
      where: { key: plan.key },
      data: { status: "SUCCEEDED", counts, finishedAt: new Date() },
    });
    return true;
  } catch (err) {
    const errorCode = isAppError(err) ? err.code : err instanceof Error ? err.name : "UNKNOWN";
    await prisma.jobRun.update({
      where: { key: plan.key },
      data: { status: "FAILED", errorCode, finishedAt: new Date() },
    });
    logger.error("job_failed", {
      job: plan.job.name,
      userId: plan.userId ?? undefined,
      attempt,
      errorCode,
    });
    return false;
  }
}

async function planRuns(ctx: JobContext, jobs: readonly JobDefinition[]): Promise<PlannedRun[]> {
  const plans: PlannedRun[] = [];
  for (const job of jobs) {
    if (job.scope !== "global") continue;
    const key = job.key(ctx);
    if (key) plans.push({ key, job, userId: null });
  }
  const userJobs = jobs.filter((job) => job.scope === "user");
  if (userJobs.length > 0) {
    const users = await prisma.user.findMany({
      select: { id: true },
      orderBy: { createdAt: "asc" },
    });
    for (const { id } of users) {
      for (const job of userJobs) {
        const key = job.key(ctx, id);
        if (key) plans.push({ key, job, userId: id });
      }
    }
  }
  return plans;
}

/** Runs every due job once and records the tick (`job_runs` key `tick:{slot}`). */
export async function runTick(
  now: Date = new Date(),
  jobs: readonly JobDefinition[] = JOBS,
): Promise<TickResult> {
  const ctx = jobContext(now);
  const result: TickResult = { ran: 0, skipped: 0, failed: 0 };
  for (const plan of await planRuns(ctx, jobs)) {
    const attempt = await claimRun(plan.key, plan.job.name, plan.userId, now);
    if (attempt === null) {
      result.skipped++;
      continue;
    }
    if (await execute(plan, attempt, ctx)) result.ran++;
    else result.failed++;
  }

  const key = tickKey(now);
  const finishedAt = new Date();
  await prisma.jobRun.upsert({
    where: { key },
    create: {
      key,
      job: "tick",
      status: "SUCCEEDED",
      counts: { ...result },
      startedAt: now,
      finishedAt,
    },
    update: { counts: { ...result }, finishedAt },
  });
  logger.info("tick", {
    job: "tick",
    count: result.ran,
    outcome: result.failed ? "failures" : "ok",
  });
  return result;
}
