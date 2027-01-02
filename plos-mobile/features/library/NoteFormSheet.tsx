import type { NoteForm } from "@/features/library/note-form";
import type { NoteCreateInput } from "@/lib/validations/note";
import { useState } from "react";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { ErrorState } from "~/components/ui/ErrorState";
import { Notice } from "~/components/ui/Notice";
import { Sheet } from "~/components/ui/Sheet";
import { Skeleton } from "~/components/ui/Skeleton";
import { useToast } from "~/components/ui/Toast";
import { useSaving } from "~/features/shared/use-save-edit";
import { closeIfAllowed } from "~/features/tasks/TaskSheets";
import { ApiError } from "~/lib/api/client";
import { checkNoteForm, type NoteFieldErrors } from "./form";
import { NoteFields } from "./NoteFields";

const SAVE_FAILED = "Couldn't save that on this phone. Try again.";

/**
 * A new Library item, filled in with `initial` (DESIGN §14.9a). Mount it when it
 * opens, so each opening starts fresh.
 */
export function NoteFormSheet({
  initial,
  loadFailed,
  blocked,
  save,
  onClose,
}: {
  /** What the form starts with; null while its text is still being read. */
  initial: NoteForm | null;
  /** Set when it couldn't be read: tries again. */
  loadFailed?: (() => void) | undefined;
  /** Why it can't be saved now. */
  blocked?: string | undefined;
  save: (body: NoteCreateInput) => Promise<unknown>;
  onClose: () => void;
}) {
  const toast = useToast();
  const saving = useSaving("new");
  const [typed, setTyped] = useState<Partial<NoteForm>>({});
  const [errors, setErrors] = useState<NoteFieldErrors>({});
  const [failed, setFailed] = useState<string | null>(null);
  const form = initial ? { ...initial, ...typed } : null;
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);

  function submit() {
    if (!form) return;
    const checked = checkNoteForm(form);
    if (!checked.ok) return setErrors(checked.fields);
    setErrors({});
    setFailed(null);
    saving.run(() => save(checked.body), {
      saved: () => {
        toast("Added to the Library");
        onClose();
      },
      failed: (error) => setFailed(error instanceof ApiError ? error.message : SAVE_FAILED),
    });
  }

  return (
    <Sheet
      open
      title="New Library item"
      busy={saving.pending}
      onClose={() => void closeIfAllowed(dirty, onClose)}
      footer={
        <>
          {blocked ? (
            <AppText variant="small" tone="inkMuted">
              {blocked}
            </AppText>
          ) : null}
          <Button
            label="Add to Library"
            fill
            loading={saving.pending}
            disabled={!form || blocked !== undefined}
            accessibilityHint={blocked}
            onPress={submit}
          />
        </>
      }
    >
      {failed ? <Notice tone="danger">{failed}</Notice> : null}
      {form ? (
        <NoteFields
          form={form}
          errors={errors}
          onChange={(changes) => setTyped((now) => ({ ...now, ...changes }))}
        />
      ) : loadFailed ? (
        <ErrorState
          message="Couldn't load the whole text. Nothing was changed."
          onRetry={loadFailed}
        />
      ) : (
        <Skeleton label="Loading the whole text" rows={3} />
      )}
    </Sheet>
  );
}
