import { defineRoute } from "@/lib/http";
import { idParamsSchema } from "@/lib/validations/notifications";
import { removeDevice } from "@/server/notifications/devices";

/** DELETE /api/push/subscriptions/:id: remove a device (API §7.17). */
export const DELETE = defineRoute(
  { auth: "session", params: idParamsSchema },
  async ({ userId, params }) => removeDevice(userId!, params.id),
);
