import "server-only";
import { isAiConfigured } from "@/server/ai/gateway";
import { runNudgeDetectors } from "@/server/nudges/service";
import { ensureMorningBrief } from "@/server/planning/start";
import { wordRanking } from "@/server/ranking/ai";
import { computeRanking } from "@/server/ranking/service";
import type { JobCounts } from "./registry";
import type { JobContext } from "./schedule";

/**
 * Morning job (PRD §8.5, ARCHITECTURE §5.6): detectors → ranking (rules) →
 * AI wording for the top items → the AI morning brief. The AI steps are
 * optional: when the AI is off or fails, the rule results stand. Sending the
 * brief as a notification arrives with Phase 12.
 */
export async function runMorning(ctx: JobContext, userId: string): Promise<JobCounts> {
  const detectors = await runNudgeDetectors(userId, { now: ctx.now });
  const ranking = await computeRanking(userId, ctx.today, ctx.now);
  const ai = isAiConfigured();
  const wording = ai ? await wordRanking(userId, ctx.today) : "SKIPPED";
  const brief = ai ? await ensureMorningBrief(userId, ctx.today, ctx.now) : null;
  return {
    nudgesCreated: detectors.created,
    doNow: ranking.doNow.length,
    today: ranking.today.length,
    aiWorded: wording === "OK" ? 1 : 0,
    brief: brief ? 1 : 0,
  };
}
