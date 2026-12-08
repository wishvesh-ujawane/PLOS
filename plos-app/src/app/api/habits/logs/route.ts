import { defineRoute } from "@/lib/http";
import { habitLogsQuerySchema } from "@/lib/validations/habit";
import { listLogs } from "@/server/habits/service";

/** GET /api/habits/logs?from&to — done days, at most 92 days (API §7.6). */
export const GET = defineRoute(
  { auth: "session", query: habitLogsQuerySchema },
  async ({ userId, query }) => listLogs(userId!, query.from, query.to),
);
