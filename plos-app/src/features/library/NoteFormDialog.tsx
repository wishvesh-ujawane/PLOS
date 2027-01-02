"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Notice } from "@/components/ui/notice";
import { useDialogSave } from "@/components/ui/use-dialog-save";
import { useEditForm } from "@/components/ui/use-synced-form";
import { AttachFiles } from "@/features/attachments/AttachFiles";
import { useFileQueue } from "@/features/attachments/use-file-queue";
import { apiFetch, refreshAfter } from "@/lib/query";
import { bodyFrom, formErrors, formFrom, type NoteSource } from "./note-form";
import { NoteFields } from "./NoteFields";
import type { Note } from "./use-notes";

export type { NoteSource };

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  source?: NoteSource | null;
  onSaved?: () => void;
}

/** New, or "from the Inbox" (PRD FR-LIB-01..03, DESIGN §14.9a). Editing is in the detail. */
export function NoteFormDialog(props: Props) {
  // One form for each Inbox item: text filled in from one is never sent to another.
  const [sourceId, setSourceId] = React.useState(props.source?.id);
  if (props.source && props.source.id !== sourceId) setSourceId(props.source.id);
  return <FormDialog key={sourceId ?? "new"} {...props} />;
}

function FormDialog({ open, onOpenChange, source, onSaved }: Props) {
  const client = useQueryClient();
  const { form, patch, dirty } = useEditForm(open, null, (n: Note | null) => formFrom(n, source));
  // Set once the item is saved while its files are still going up (B-02): the dialog stays.
  const [savedId, setSavedId] = React.useState<string | null>(null);
  const filed = React.useRef(false);
  const queue = useFileQueue({
    ...(savedId ? { parent: { noteId: savedId } } : {}),
    onAttached: () => void refreshAfter(client, "notes"),
    onNothingLeft: close,
  });
  const { fields, saving, save } = useDialogSave({
    open,
    // Closed by `onSaved` below, which knows whether files are still to go.
    onClose: () => {},
    refresh: () => refreshAfter(client, "notes"),
  });
  const uploading = queue.files.some((f) => f.status === "uploading" || f.status === "waiting");
  const failed = queue.files.some((f) => f.status === "failed");

  function close() {
    const done = filed.current;
    filed.current = false;
    queue.clear();
    setSavedId(null);
    onOpenChange(false);
    // After closing, so that nothing holds the page when the Inbox moves on.
    if (done) onSaved?.();
  }

  function submit() {
    if (filed.current || queue.preparing) return;
    const name = form.title.trim();
    void save(
      (limit, keyFor) => {
        const note = bodyFrom(form);
        const body = source ? { to: "NOTE", fields: note } : note;
        return apiFetch<{ id: string } | { created: { id: string } }>(
          source ? `/api/inbox/${source.id}/convert` : "/api/notes",
          { method: "POST", body, idempotencyKey: keyFor(body), signal: limit },
        );
      },
      {
        name,
        message: "Added to the Library",
        onSaved: (result) => {
          filed.current = true;
          if (!queue.hasFiles()) return close();
          const noteId = "created" in result ? result.created.id : result.id;
          setSavedId(noteId);
          void queue.send({ noteId });
        },
      },
    );
  }

  return (
    <Dialog
      open={open}
      busy={saving}
      onOpenChange={(next) => (next ? onOpenChange(true) : close())}
      title="New Library item"
      dirty={savedId ? queue.pending : dirty || queue.pending}
      footer={
        savedId ? (
          <Button variant="secondary" loading={uploading} onClick={close}>
            Close
          </Button>
        ) : (
          <>
            <Button variant="secondary" onClick={close}>
              Cancel
            </Button>
            <Button loading={saving} disabled={queue.preparing} onClick={submit}>
              Add to Library
            </Button>
          </>
        )
      }
    >
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <AttachFiles queue={queue}>
          {({ button, list }) => (
            <div className="space-y-4">
              {savedId ? (
                <Notice tone={failed ? "attention" : "success"}>
                  Added to the Library.{failed ? " A file wasn't uploaded." : ""}
                </Notice>
              ) : (
                <>
                  {fields._root ? <Notice tone="danger">{fields._root}</Notice> : null}
                  <NoteFields form={form} patch={patch} errors={formErrors(fields)} />
                </>
              )}
              {list}
              {button}
            </div>
          )}
        </AttachFiles>
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Dialog>
  );
}
