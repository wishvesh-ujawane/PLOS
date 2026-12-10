import { defineRoute } from "@/lib/http";
import { habitCreateSchema, habitsQuerySchema } from "@/lib/validations/habit";
import { createHabit, listHabits } from "@/server/habits/service";

/** GET /api/habits — with `streak`, `doneToday`, `dueToday` (API §7.6). */
export const GET = defineRoute(
  { auth: "session", query: habitsQuerySchema },
  async ({ userId, query }) =>
    listHabits(userId!, { includeArchived: query.includeArchived === "true" }),
);

/** POST /api/habits */
export const POST = defineRoute(
  { auth: "session", body: habitCreateSchema, status: 201, idempotent: true },
  async ({ userId, body }) => createHabit(userId!, body),
);
