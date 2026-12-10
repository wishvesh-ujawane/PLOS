import { defineRoute } from "@/lib/http";
import { sessionCreateSchema, sessionsQuerySchema } from "@/lib/validations/chat";
import { createSession, listSessions } from "@/server/chat/service";

/** GET /api/chat/sessions: open chats, pinned first; `?archived=true` for archived ones (API §7.15). */
export const GET = defineRoute(
  { auth: "session", query: sessionsQuerySchema },
  async ({ userId, query }) => listSessions(userId!, { archived: query.archived === "true" }),
);

/** POST /api/chat/sessions */
export const POST = defineRoute(
  { auth: "session", body: sessionCreateSchema, status: 201, idempotent: true },
  async ({ userId, body }) => createSession(userId!, body),
);
