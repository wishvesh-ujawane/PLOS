import { defineRoute } from "@/lib/http";
import { attachmentParamsSchema } from "@/lib/validations/attachment";
import { attachmentUrl } from "@/server/attachments/service";

/** GET /api/attachments/:id/url: a fresh signed link, 1 hour (API §7.6c). */
export const GET = defineRoute(
  { auth: "session", params: attachmentParamsSchema },
  async ({ userId, params }) => attachmentUrl(userId!, params.id),
);
