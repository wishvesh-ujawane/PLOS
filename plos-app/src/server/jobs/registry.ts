import "server-only";
import { z } from "zod";
import { runNudgeDetectors } from "@/server/nudges/service";
import { computeRanking } from "@/server/ranking/service";
import { nudgesKey, rankingKey, upkeepKey, type JobContext } from "./schedule";
import { runUpkeep } from "./upkeep";

/**
 * Job registry (DATABASE §3 `job_runs.job`, ARCHITECTURE §5.6). `key` returns
 * the run key when the job is due, or null. Later phases add the morning brief,
 * evening prompt, weekly draft and notification dispatch here.
 */
export const jobCountsSchema = z.record(z.string(), z.number().int().min(0));
export type JobCounts = z.infer<typeof jobCountsSchema>;

interface GlobalJob {
  name: string;
  scope: "global";
  key(ctx: JobContext): string | null;
  run(ctx: JobContext): Promise<JobCounts>;
}

interface UserJob {
  name: string;
  scope: "user";
  key(ctx: JobContext, userId: string): string | null;
  run(ctx: JobContext, userId: string): Promise<JobCounts>;
}

export type JobDefinition = GlobalJob | UserJob;

export const JOBS: readonly JobDefinition[] = [
  {
    name: "upkeep",
    scope: "global",
    key: upkeepKey,
    run: (ctx) => runUpkeep(ctx.now),
  },
  {
    name: "nudges",
    scope: "user",
    key: nudgesKey,
    async run(ctx, userId) {
      const r = await runNudgeDetectors(userId, { now: ctx.now });
      return {
        created: r.created,
        updated: r.updated,
        resolved: r.resolved,
        failed: r.failed.length,
      };
    },
  },
  {
    name: "ranking",
    scope: "user",
    key: rankingKey,
    async run(ctx, userId) {
      const r = await computeRanking(userId, ctx.today, ctx.now);
      return { doNow: r.doNow.length, today: r.today.length };
    },
  },
];
