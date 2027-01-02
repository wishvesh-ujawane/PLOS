import { defineRoute } from "@/lib/http";
import { attachmentParamsSchema, attachmentTextSchema } from "@/lib/validations/attachment";
import { deleteAttachment } from "@/server/attachments/service";
import { correctText, getAttachment } from "@/server/attachments/text";

/** GET /api/attachments/:id: one file with the text read from it (API §7.6c). */
export const GET = defineRoute(
  { auth: "session", params: attachmentParamsSchema },
  async ({ userId, params }) => getAttachment(userId!, params.id),
);

/** PATCH /api/attachments/:id: the owner corrects that text. */
export const PATCH = defineRoute(
  { auth: "session", params: attachmentParamsSchema, body: attachmentTextSchema },
  async ({ userId, params, body }) => correctText(userId!, params.id, body),
);

/** DELETE /api/attachments/:id: removes the record, then the file (API §7.6c). */
export const DELETE = defineRoute(
  { auth: "session", params: attachmentParamsSchema },
  async ({ userId, params }) => deleteAttachment(userId!, params.id),
);
