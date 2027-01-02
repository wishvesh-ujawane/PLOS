import type { NoteCreateInput, NoteUpdateInput } from "@/lib/validations/note";
import { LABEL_LENGTH, startOf } from "~/features/inbox/long-note";
import { madeOn, queueAction } from "~/lib/sync/registry";
import { hasAllText, type Note } from "./schemas";

const named = (title: string) => startOf(title, LABEL_LENGTH);

/**
 * Library changes that work offline (ARCHITECTURE §19.5, PRD FR-MOB-04): add, edit
 * and delete. "To Library" from the Inbox is online-only.
 */
export const createNote = queueAction<NoteCreateInput>("note.create", {
  creates: true,
  build: (input) => ({
    method: "POST",
    path: "/api/notes",
    body: input,
    label: `Library: ${named(input.title)}`,
  }),
});

export const updateNote = queueAction<{
  id: string;
  title: string;
  patch: NoteUpdateInput;
  /** The item as the form showed it. */
  from: Note;
}>("note.update", {
  build: ({ id, title, patch, from }) => {
    // The last guard against saving the start of a text over all of it.
    if (patch.body !== undefined && !hasAllText(from)) {
      throw new Error("A cut text can't be saved.");
    }
    return {
      method: "PATCH",
      path: `/api/notes/${id}`,
      body: patch,
      label: `Library: ${named(title)}`,
      ...madeOn(from, patch),
    };
  },
});

export const deleteNote = queueAction<{ id: string; title: string }>("note.delete", {
  build: ({ id, title }) => ({
    method: "DELETE",
    path: `/api/notes/${id}`,
    label: `Delete from Library: ${named(title)}`,
  }),
});
