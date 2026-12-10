import { defineRoute } from "@/lib/http";
import { peopleQuerySchema, personCreateSchema } from "@/lib/validations/relations";
import { createPerson, listPeople } from "@/server/relations/service";

/** GET /api/people — active people (or `?archived=true`), by name (API §7.14). */
export const GET = defineRoute(
  { auth: "session", query: peopleQuerySchema },
  async ({ userId, query }) => listPeople(userId!, { archived: query.archived === "true" }),
);

/** POST /api/people */
export const POST = defineRoute(
  { auth: "session", body: personCreateSchema, status: 201, idempotent: true },
  async ({ userId, body }) => createPerson(userId!, body),
);
