"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Notice } from "@/components/ui/notice";
import { useDialogSave } from "@/components/ui/use-dialog-save";
import { useEditForm } from "@/components/ui/use-synced-form";
import { apiFetch, refreshAfter } from "@/lib/query";
import { bodyFrom, formFrom, type NoteSource } from "./note-form";
import { NoteFields } from "./NoteFields";
import type { Note } from "./use-notes";

export type { NoteSource };

/** New, or "from the Inbox" (PRD FR-LIB-01..03, DESIGN §14.9a). Editing is in the detail. */
export function NoteFormDialog({
  open,
  onOpenChange,
  source,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  source?: NoteSource | null;
  onSaved?: () => void;
}) {
  const client = useQueryClient();
  const { form, patch, dirty } = useEditForm(open, null, (n: Note | null) => formFrom(n, source));
  const { fields, saving, save } = useDialogSave({
    open,
    onClose: () => onOpenChange(false),
    refresh: () => refreshAfter(client, "notes"),
  });

  function submit() {
    const name = form.title.trim();
    void save(
      (limit, keyFor) => {
        const note = bodyFrom(form);
        const body = source ? { to: "NOTE", fields: note } : note;
        return apiFetch(source ? `/api/inbox/${source.id}/convert` : "/api/notes", {
          method: "POST",
          body,
          idempotencyKey: keyFor(body),
          signal: limit,
        });
      },
      { name, message: "Added to the Library", ...(onSaved ? { onSaved } : {}) },
    );
  }

  return (
    <Dialog
      open={open}
      busy={saving}
      onOpenChange={onOpenChange}
      title="New Library item"
      dirty={dirty}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={saving} onClick={submit}>
            Add to Library
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {fields._root ? <Notice tone="danger">{fields._root}</Notice> : null}
        <NoteFields form={form} patch={patch} errors={fields} />
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Dialog>
  );
}
