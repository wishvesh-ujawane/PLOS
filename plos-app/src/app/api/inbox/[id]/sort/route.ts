import { defineRoute } from "@/lib/http";
import { inboxParamsSchema, inboxSortSchema } from "@/lib/validations/inbox";
import { listSuggestions, sortItem } from "@/server/inbox/sort";

/** Two 60 s AI calls (the answer and one retry) and the writes. */
export const maxDuration = 150;

/** GET /api/inbox/:id/sort: suggestions from this note still waiting (API §7.6). */
export const GET = defineRoute(
  { auth: "session", params: inboxParamsSchema },
  async ({ userId, params }) => listSuggestions(userId!, params.id),
);

/** POST /api/inbox/:id/sort: ask the AI to sort one part of the note (V2 §9.1). */
export const POST = defineRoute(
  {
    auth: "session",
    params: inboxParamsSchema,
    body: inboxSortSchema,
    // API §11: AI-triggering endpoints share 20 calls an hour.
    rateLimit: ({ userId }) => [{ key: `ai:user:${userId}`, limit: 20, windowSeconds: 3600 }],
  },
  async ({ userId, params, body }) => sortItem(userId!, params.id, body.part),
);
