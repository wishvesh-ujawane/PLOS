import { defineRoute, runAfterResponse } from "@/lib/http";
import { runTick } from "@/server/jobs/runner";

/** The scheduled jobs run after the 202 reply; allow them the full function time. */
export const maxDuration = 300;

/**
 * POST /api/cron/tick (API §9). Called every 15 minutes by Supabase pg_cron with
 * `Authorization: Bearer <CRON_SECRET>`. Replies at once; due jobs run in `after()`.
 */
export const POST = defineRoute({ auth: "cron", status: 202 }, async () => {
  await runAfterResponse(async () => {
    await runTick();
  });
  return { accepted: true };
});
