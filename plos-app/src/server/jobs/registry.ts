import "server-only";
import { z } from "zod";
import { isAiConfigured } from "@/server/ai/gateway";
import { archiveIdleChats } from "@/server/chat/service";
import { markMissedDoses } from "@/server/health/medicines";
import { dispatchNotifications } from "@/server/notifications/dispatcher";
import { runNudgeDetectors } from "@/server/nudges/service";
import { refreshProfileAi } from "@/server/profile/ai";
import { prepareWeeklyDraft } from "@/server/reviews/service";
import { remindToBackUp } from "./backup-task";
import { runMorning } from "./morning";
import {
  backupTaskKey,
  chatArchiveKey,
  dosesKey,
  morningKey,
  notifyKey,
  nudgesKey,
  profileKey,
  reviewDraftKey,
  upkeepKey,
  type JobContext,
} from "./schedule";
import { runUpkeep } from "./upkeep";

/**
 * Job registry (DATABASE §3 `job_runs.job`, ARCHITECTURE §5.6). `key` returns
 * the run key when the job is due, or null. The evening prompt is the
 * EVENING_CHECKIN notification, sent by `notify`.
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
    name: "chat_archive",
    scope: "global",
    key: chatArchiveKey,
    run: async (ctx) => ({ archived: await archiveIdleChats(ctx.now) }),
  },
  {
    // Before the morning job, so the ranking already sees the task.
    name: "backup_task",
    scope: "user",
    key: backupTaskKey,
    run: async (ctx, userId) => ({
      created: (await remindToBackUp(userId, ctx.today, ctx.now)) ? 1 : 0,
    }),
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
    name: "doses",
    scope: "user",
    key: dosesKey,
    run: async (ctx, userId) => ({ missed: await markMissedDoses(userId, ctx.now) }),
  },
  {
    name: "morning",
    scope: "user",
    key: morningKey,
    run: runMorning,
  },
  {
    name: "profile",
    scope: "user",
    // Only when the AI is on: nothing to do otherwise.
    key: (ctx, userId) => (isAiConfigured("large") ? profileKey(ctx, userId) : null),
    async run(ctx, userId) {
      const r = await refreshProfileAi(userId, {}, ctx.now);
      return { rewritten: r.rewritten, fallback: r.aiStatus === "FALLBACK" ? 1 : 0 };
    },
  },
  {
    name: "review_draft",
    scope: "user",
    // Without the AI the review needs no preparing: its numbers are computed on open.
    key: (ctx, userId) => (isAiConfigured("large") ? reviewDraftKey(ctx, userId) : null),
    async run(ctx, userId) {
      const outcome = await prepareWeeklyDraft(userId, ctx.now);
      return { ready: outcome === "READY" ? 1 : 0, fallback: outcome === "FAILED" ? 1 : 0 };
    },
  },
  {
    // Last, so the brief, missed doses and review draft are ready before they're announced.
    name: "notify",
    scope: "user",
    key: notifyKey,
    run: async (ctx, userId) => ({ ...(await dispatchNotifications(userId, ctx)) }),
  },
];
