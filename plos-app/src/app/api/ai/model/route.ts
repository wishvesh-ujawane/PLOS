import { defineRoute } from "@/lib/http";
import { aiModelSchema } from "@/lib/validations/ai";
import { getModelSetting, saveModelSetting } from "@/server/ai/model";

/** GET /api/ai/model: the chosen, default and active model (F1). */
export const GET = defineRoute({ auth: "session" }, async ({ userId }) => getModelSetting(userId!));

/** PUT /api/ai/model: `{ model }` (checked by a test call first) or `{ model: null }` for the default. */
export const PUT = defineRoute(
  {
    auth: "session",
    body: aiModelSchema,
    // API §11: AI-triggering endpoints share 20 calls an hour.
    rateLimit: ({ userId }) => [{ key: `ai:user:${userId}`, limit: 20, windowSeconds: 3600 }],
  },
  async ({ userId, body }) => saveModelSetting(userId!, body),
);
