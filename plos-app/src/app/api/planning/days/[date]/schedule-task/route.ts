import { defineRoute } from "@/lib/http";
import { dateParamsSchema, scheduleTaskSchema } from "@/lib/validations/planning";
import { scheduleTask } from "@/server/planning/service";

/** POST /api/planning/days/:date/schedule-task — a block linked to the task (FR-PLN-05). */
export const POST = defineRoute(
  {
    auth: "session",
    params: dateParamsSchema,
    body: scheduleTaskSchema,
    status: 201,
    idempotent: true,
  },
  async ({ userId, params, body }) => scheduleTask(userId!, params.date, body),
);
