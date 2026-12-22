import { useState } from "react";
import {
  afterSave,
  changedElsewhere,
  changedKeys,
  keepMine,
  openEdits,
  withChange,
  withoutEdit,
  type Draft,
  type Edits,
} from "./edits";

/**
 * A form over saved values that keeps only what the owner changed (edits.ts).
 * `openKey` names what is being edited: a new one, or `null` for closed,
 * starts again without edits.
 */
export function useEdits<F extends object>(saved: F, openKey: string | null) {
  const [draft, setDraft] = useState<Draft<F>>({ edits: {}, startedFrom: {} });
  const [shownFor, setShownFor] = useState(openKey);
  const reopened = openKey !== shownFor;
  let open = openEdits(saved, draft.edits);
  if (reopened) {
    setShownFor(openKey);
    setDraft({ edits: {}, startedFrom: {} });
    open = {};
  } else if (open !== draft.edits) {
    setDraft({ ...draft, edits: open });
  }
  return {
    form: { ...saved, ...open } as F,
    /** The saved values now, for the fields to ask about. */
    latest: saved,
    changed: changedKeys(open),
    /** Edited fields that also changed on the server: ask before saving them. */
    changedElsewhere: reopened ? [] : changedElsewhere(saved, draft),
    /** True for the one render where the form starts again: clear its errors then. */
    reopened,
    patch: (change: Edits<F>) => setDraft((current) => withChange(current, saved, change)),
    /** Call after a save when the form stays open; `keys` when only some fields were sent. */
    saved: (sent: F, stored: F, keys?: readonly (keyof F)[]) =>
      setDraft((current) => afterSave(current, sent, stored, keys)),
    drop: (key: keyof F) => setDraft((current) => withoutEdit(current, key)),
    keepMine: (key: keyof F) => setDraft((current) => keepMine(current, saved, key)),
  };
}
