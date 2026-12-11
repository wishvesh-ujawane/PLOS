import { defineRoute } from "@/lib/http";
import { getSuccessMetrics } from "@/server/metrics/service";

/** GET /api/metrics: the 8-week success criteria (PRD §16, API §7.2, IMPLEMENTATION-PLAN 14.8). */
export const GET = defineRoute({ auth: "session" }, async ({ userId }) =>
  getSuccessMetrics(userId!),
);
