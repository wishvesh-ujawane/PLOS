import { defineRoute } from "@/lib/http";
import { attachmentParamsSchema } from "@/lib/validations/attachment";
import { deleteAttachment } from "@/server/attachments/service";

/** DELETE /api/attachments/:id: removes the record, then the file (API §7.6c). */
export const DELETE = defineRoute(
  { auth: "session", params: attachmentParamsSchema },
  async ({ userId, params }) => deleteAttachment(userId!, params.id),
);
