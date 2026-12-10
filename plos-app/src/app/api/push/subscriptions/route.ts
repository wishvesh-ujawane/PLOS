import { defineRoute } from "@/lib/http";
import { subscriptionSchema } from "@/lib/validations/notifications";
import { listDevices, registerDevice } from "@/server/notifications/devices";

/** GET /api/push/subscriptions: this owner's devices (API §7.17). */
export const GET = defineRoute({ auth: "session" }, async ({ userId }) => listDevices(userId!));

/** POST /api/push/subscriptions: register this browser after permission is granted. */
export const POST = defineRoute(
  { auth: "session", body: subscriptionSchema, status: 201 },
  async ({ userId, body }) => registerDevice(userId!, body),
);
