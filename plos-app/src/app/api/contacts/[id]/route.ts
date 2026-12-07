import { defineRoute } from "@/lib/http";
import { idParamsSchema } from "@/lib/validations/relations";
import { deleteContact } from "@/server/relations/service";

/** DELETE /api/contacts/:id (API §7.14). */
export const DELETE = defineRoute(
  { auth: "session", params: idParamsSchema },
  async ({ userId, params }) => deleteContact(userId!, params.id),
);
