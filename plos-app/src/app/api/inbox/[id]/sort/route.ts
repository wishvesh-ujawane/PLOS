import { defineRoute } from "@/lib/http";
import { inboxParamsSchema } from "@/lib/validations/inbox";
import { listSuggestions, sortItem } from "@/server/inbox/sort";

/** GET /api/inbox/:id/sort: suggestions from this note still waiting (API §7.6). */
export const GET = defineRoute(
  { auth: "session", params: inboxParamsSchema },
  async ({ userId, params }) => listSuggestions(userId!, params.id),
);

/** POST /api/inbox/:id/sort: ask the AI to sort the note into suggestions (V2 §9.1). */
export const POST = defineRoute(
  {
    auth: "session",
    params: inboxParamsSchema,
    // API §11: AI-triggering endpoints share 20 calls an hour.
    rateLimit: ({ userId }) => [{ key: `ai:user:${userId}`, limit: 20, windowSeconds: 3600 }],
  },
  async ({ userId, params }) => sortItem(userId!, params.id),
);
