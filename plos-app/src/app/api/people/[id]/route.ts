import { defineRoute } from "@/lib/http";
import { idParamsSchema, personUpdateSchema } from "@/lib/validations/relations";
import { deletePerson, getPerson, updatePerson } from "@/server/relations/service";

/** GET /api/people/:id — with key dates and the last 50 contacts (API §7.14). */
export const GET = defineRoute(
  { auth: "session", params: idParamsSchema },
  async ({ userId, params }) => getPerson(userId!, params.id),
);

/** PATCH /api/people/:id — edit, or archive with `{ archived: true }`. */
export const PATCH = defineRoute(
  { auth: "session", params: idParamsSchema, body: personUpdateSchema },
  async ({ userId, params, body }) => updatePerson(userId!, params.id, body),
);

/** DELETE /api/people/:id — removes their contact history; key dates stay, unlinked. */
export const DELETE = defineRoute(
  { auth: "session", params: idParamsSchema },
  async ({ userId, params }) => deletePerson(userId!, params.id),
);
