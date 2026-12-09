import { defineRoute } from "@/lib/http";
import { aiUsageQuerySchema } from "@/lib/validations/data";
import { currentMonth, usageByFeature } from "@/server/ai/usage";

/** GET /api/ai-usage?month=YYYY-MM: AI usage by feature (API §7.2). */
export const GET = defineRoute(
  { auth: "session", query: aiUsageQuerySchema },
  async ({ userId, query }) => {
    const month = query.month ?? currentMonth();
    return { month, rows: await usageByFeature(userId!, month) };
  },
);
