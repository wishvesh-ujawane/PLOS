import { defineRoute, sseResponse, withMeta } from "@/lib/http";
import {
  messagesQuerySchema,
  sendMessageSchema,
  sessionParamsSchema,
} from "@/lib/validations/chat";
import { listMessages } from "@/server/chat/service";
import { runTurn, startTurn } from "@/server/chat/turn";

/** Chat replies stream for up to 2 minutes (ARCHITECTURE §9.2). */
export const maxDuration = 120;

/** GET /api/chat/sessions/:id/messages: newest first, with action chips. */
export const GET = defineRoute(
  { auth: "session", params: sessionParamsSchema, query: messagesQuerySchema },
  async ({ userId, params, query }) => {
    const { items, nextCursor } = await listMessages(userId!, params.id, query);
    return withMeta(items, { nextCursor });
  },
);

/** POST /api/chat/sessions/:id/messages: saves the message, streams the reply (SSE). */
export const POST = defineRoute(
  {
    auth: "session",
    params: sessionParamsSchema,
    body: sendMessageSchema,
    rateLimit: ({ userId }) => [{ key: `chat:user:${userId}`, limit: 30, windowSeconds: 600 }],
  },
  async ({ req, userId, params, body }) => {
    const turn = await startTurn(userId!, params.id, body.content);
    return sseResponse(runTurn(turn, req.signal));
  },
);
