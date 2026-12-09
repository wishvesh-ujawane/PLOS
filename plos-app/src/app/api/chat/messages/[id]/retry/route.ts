import { defineRoute, sseResponse } from "@/lib/http";
import { sessionParamsSchema } from "@/lib/validations/chat";
import { runTurn, startRetry } from "@/server/chat/turn";

export const maxDuration = 120;

/** POST /api/chat/messages/:id/retry: regenerates a failed reply (SSE), no duplicate user message. */
export const POST = defineRoute(
  {
    auth: "session",
    params: sessionParamsSchema,
    rateLimit: ({ userId }) => [{ key: `chat:user:${userId}`, limit: 30, windowSeconds: 600 }],
  },
  async ({ req, userId, params }) =>
    sseResponse(runTurn(await startRetry(userId!, params.id), req.signal)),
);
