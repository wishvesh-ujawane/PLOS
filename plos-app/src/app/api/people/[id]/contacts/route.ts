import { defineRoute } from "@/lib/http";
import { contactCreateSchema, idParamsSchema } from "@/lib/validations/relations";
import { logContact } from "@/server/relations/service";

/** POST /api/people/:id/contacts — log being in touch (API §7.14, PRD FR-REL-04). */
export const POST = defineRoute(
  {
    auth: "session",
    params: idParamsSchema,
    body: contactCreateSchema,
    status: 201,
    idempotent: true,
  },
  async ({ userId, params, body }) => logContact(userId!, params.id, body),
);
