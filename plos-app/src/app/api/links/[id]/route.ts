import { defineRoute } from "@/lib/http";
import { linkParamsSchema } from "@/lib/validations/link";
import { deleteLink } from "@/server/links/service";

/** DELETE /api/links/:id: unlinks; both records stay (API §7.6d). */
export const DELETE = defineRoute(
  { auth: "session", params: linkParamsSchema },
  async ({ userId, params }) => deleteLink(userId!, params.id),
);
