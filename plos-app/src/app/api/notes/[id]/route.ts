import { defineRoute } from "@/lib/http";
import { noteParamsSchema, noteUpdateSchema } from "@/lib/validations/note";
import { deleteNote, getNote, updateNote } from "@/server/notes/service";

/** GET /api/notes/:id — one item with all of its text (API §7.6b). */
export const GET = defineRoute(
  { auth: "session", params: noteParamsSchema },
  async ({ userId, params }) => getNote(userId!, params.id),
);

/** PATCH /api/notes/:id */
export const PATCH = defineRoute(
  { auth: "session", params: noteParamsSchema, body: noteUpdateSchema },
  async ({ userId, params, body }) => updateNote(userId!, params.id, body),
);

/** DELETE /api/notes/:id */
export const DELETE = defineRoute(
  { auth: "session", params: noteParamsSchema },
  async ({ userId, params }) => deleteNote(userId!, params.id),
);
