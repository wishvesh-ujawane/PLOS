import { defineRoute } from "@/lib/http";
import { attachmentCreateSchema } from "@/lib/validations/attachment";
import { attachFile } from "@/server/attachments/service";

/** POST /api/attachments: keeps an uploaded file with an Inbox or Library item (API §7.6c). */
export const POST = defineRoute(
  { auth: "session", body: attachmentCreateSchema, status: 201 },
  async ({ userId, body }) => attachFile(userId!, body),
);
