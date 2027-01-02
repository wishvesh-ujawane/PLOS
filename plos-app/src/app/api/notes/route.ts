import { defineRoute } from "@/lib/http";
import { noteCreateSchema, notesQuerySchema } from "@/lib/validations/note";
import { createNote, listNotes } from "@/server/notes/service";

/** GET /api/notes — the Library, newest change first (API §7.6b). */
export const GET = defineRoute(
  { auth: "session", query: notesQuerySchema },
  async ({ userId, query }) => listNotes(userId!, query),
);

/** POST /api/notes: answers with a preview (API §7.6b). */
export const POST = defineRoute(
  { auth: "session", body: noteCreateSchema, status: 201 },
  async ({ userId, body }) => createNote(userId!, body),
);
