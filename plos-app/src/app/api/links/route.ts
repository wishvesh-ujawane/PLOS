import { defineRoute } from "@/lib/http";
import { linkCreateSchema, linkQuerySchema } from "@/lib/validations/link";
import { createLink, listRelated } from "@/server/links/service";

/** GET /api/links?type&id: what is related to one record (API §7.6d). */
export const GET = defineRoute(
  { auth: "session", query: linkQuerySchema },
  async ({ userId, query }) => listRelated(userId!, query),
);

/** POST /api/links: links two records, once per pair. */
export const POST = defineRoute(
  { auth: "session", body: linkCreateSchema, status: 201 },
  async ({ userId, body }) =>
    createLink(
      userId!,
      { type: body.fromType, id: body.fromId },
      { type: body.toType, id: body.toId },
    ),
);
