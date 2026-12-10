import { defineRoute } from "@/lib/http";
import { trendsQuerySchema } from "@/lib/validations/health";
import { trends } from "@/server/health/service";

/** GET /api/health/trends?metric&days=7|30|90: points, average and the workout streak. */
export const GET = defineRoute(
  { auth: "session", query: trendsQuerySchema },
  async ({ userId, query }) => trends(userId!, query.metric, Number(query.days ?? "7")),
);
