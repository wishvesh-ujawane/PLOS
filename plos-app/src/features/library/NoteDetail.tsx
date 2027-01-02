"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Pencil, Trash2 } from "lucide-react";
import { useToday } from "@/components/layout/use-today";
import { PillarChip, StatusChip } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, DiscardDialog } from "@/components/ui/dialog";
import { NoteBody } from "@/components/ui/NoteBody";
import { Notice } from "@/components/ui/notice";
import { SkeletonRegion } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/states";
import { notify } from "@/components/ui/toast";
import { useBusyFocus, useDialogSave } from "@/components/ui/use-dialog-save";
import { useEditForm } from "@/components/ui/use-synced-form";
import { ItemFiles } from "@/features/attachments/ItemFiles";
import { RelatedPanel } from "@/features/links/RelatedPanel";
import { usePillarOptions } from "@/features/tasks/use-tasks";
import { QUOTED_IN_CHAT } from "@/lib/chat";
import { formatDay, todayIst } from "@/lib/dates";
import { NOTE_KIND_LABELS, reviewDue } from "@/lib/notes";
import { ApiError, apiFetch, refreshAfter } from "@/lib/query";
import { bodyFrom, DECISION_FIELDS, formFrom } from "./note-form";
import { PastReviews, ReviewDecision } from "./DecisionReview";
import { NoteClashes, NoteFields } from "./NoteFields";
import { useNote, type Note } from "./use-notes";

/**
 * The open Library item beside the list, or in a sheet on a phone (DESIGN §8.30, §14.9a):
 * read it, or edit it in place. Unsaved text is reported through `onDirtyChange`.
 */
export function NoteDetail({
  id,
  onDeleted,
  onDirtyChange,
}: {
  id: string;
  onDeleted: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const note = useNote(id);
  if (note.data) {
    return <NoteView note={note.data} onDeleted={onDeleted} onDirtyChange={onDirtyChange} />;
  }
  if (note.error instanceof ApiError && note.error.status === 404) {
    return <Notice tone="danger">This item doesn&apos;t exist or was deleted.</Notice>;
  }
  if (note.isError) {
    return (
      <ErrorState
        message="Couldn't load this item. Your data is safe. Try again."
        onRetry={() => void note.refetch()}
      />
    );
  }
  return <SkeletonRegion label="Loading item" lines={6} />;
}

function NoteView({
  note,
  onDeleted,
  onDirtyChange,
}: {
  note: Note;
  onDeleted: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [editing, setEditing] = React.useState(false);
  // Unsaved text in the editor, or a file not uploaded yet: either one holds the item.
  const [unsavedText, setUnsavedText] = React.useState(false);
  const [unsentFiles, setUnsentFiles] = React.useState(false);
  const unsaved = unsavedText || unsentFiles;
  React.useEffect(() => {
    onDirtyChange(unsaved);
    return () => onDirtyChange(false);
  }, [unsaved, onDirtyChange]);
  const editRef = React.useRef<HTMLButtonElement>(null);
  const wasEditing = React.useRef(false);
  React.useEffect(() => {
    if (wasEditing.current && !editing) editRef.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  return (
    <div className="space-y-4">
      {editing ? (
        <NoteEditor note={note} onDone={() => setEditing(false)} onDirtyChange={setUnsavedText} />
      ) : (
        <NoteReading
          note={note}
          editRef={editRef}
          onEdit={() => setEditing(true)}
          onDeleted={onDeleted}
        />
      )}
      <ItemFiles
        parent={{ noteId: note.id }}
        files={note.attachments ?? []}
        onBusyChange={setUnsentFiles}
      />
      {editing ? null : (
        <RelatedPanel type="note" id={note.id} className="border-t border-line pt-4" />
      )}
    </div>
  );
}

function NoteReading({
  note,
  editRef,
  onEdit,
  onDeleted,
}: {
  note: Note;
  editRef: React.Ref<HTMLButtonElement>;
  onEdit: () => void;
  onDeleted: () => void;
}) {
  const client = useQueryClient();
  const today = useToday();
  const pillars = usePillarOptions();
  const [confirming, setConfirming] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const pillar = pillars.data?.find((p) => p.id === note.pillarId);
  const decision = note.kind === "DECISION";
  const due = reviewDue(note, today);

  async function remove() {
    setDeleting(true);
    setError(null);
    try {
      await apiFetch(`/api/notes/${note.id}`, { method: "DELETE" });
      setConfirming(false);
      // Before the lists refresh: the next row has to be known while this one is still there.
      onDeleted();
      notify("Deleted");
      await refreshAfter(client, "notes");
    } catch (err) {
      setConfirming(false);
      setError(err instanceof ApiError ? err.message : "Couldn't delete. Try again.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-small text-ink-muted">
        <StatusChip>{NOTE_KIND_LABELS[note.kind]}</StatusChip>
        {pillar ? <PillarChip pillar={pillar.key} name={pillar.name} /> : null}
        <span>Changed {formatDay(todayIst(new Date(note.updatedAt)), { today })}</span>
        {due ? <StatusChip tone="attention">Review due</StatusChip> : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {decision ? <ReviewDecision note={note} due={due} /> : null}
        <Button ref={editRef} variant="secondary" onClick={onEdit}>
          <Pencil aria-hidden="true" />
          Edit
        </Button>
        <Button variant="destructive-ghost" onClick={() => setConfirming(true)}>
          <Trash2 aria-hidden="true" />
          Delete
        </Button>
      </div>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {note.useWithAi ? null : (
        <Notice>
          Don&apos;t use with AI is on: PLOS leaves this out when it answers from your Library.
        </Notice>
      )}
      {note.url ? (
        <p>
          <a
            href={note.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 max-w-full items-center gap-2 text-accent underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent tablet:min-h-6"
          >
            <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
            <span className="min-w-0 break-all">{note.url}</span>
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </p>
      ) : null}
      {note.body ? (
        <div className="space-y-1 border-t border-line pt-4">
          {decision ? <SectionName>What you decided</SectionName> : null}
          <NoteBody key={note.updatedAt} text={note.body} />
        </div>
      ) : decision || note.url ? null : (
        <p className="border-t border-line pt-4 text-body text-ink-muted">No text yet.</p>
      )}
      {decision
        ? DECISION_FIELDS.map(([key, label]) =>
            note[key] ? (
              <div key={key} className="space-y-1">
                <SectionName>{label}</SectionName>
                <p className="whitespace-pre-wrap break-words text-body">{note[key]}</p>
              </div>
            ) : null,
          )
        : null}
      {decision && note.reviewOn ? (
        <div className="space-y-1">
          <SectionName>Review on</SectionName>
          <p className="text-body">{formatDay(note.reviewOn, { today })}</p>
        </div>
      ) : null}
      {decision ? <PastReviews outcome={note.outcome} /> : null}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Delete '${note.title}'?`}
        description={`This can't be undone. ${QUOTED_IN_CHAT}`}
        confirmLabel="Delete"
        loading={deleting}
        onConfirm={() => void remove()}
      />
    </div>
  );
}

function SectionName({ children }: { children: React.ReactNode }) {
  return <h3 className="text-small font-semibold text-ink-muted">{children}</h3>;
}

function NoteEditor({
  note,
  onDone,
  onDirtyChange,
}: {
  note: Note;
  onDone: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const client = useQueryClient();
  const edit = useEditForm(true, note, (n) => formFrom(n));
  const { fields, saving, save } = useDialogSave({
    open: true,
    onClose: onDone,
    refresh: () => refreshAfter(client, "notes"),
  });
  const [discarding, setDiscarding] = React.useState(false);
  const formRef = React.useRef<HTMLFormElement>(null);
  const titleRef = React.useRef<HTMLInputElement>(null);
  useBusyFocus(saving, formRef);
  React.useEffect(() => titleRef.current?.focus(), []);

  const unsaved = edit.dirty || saving;
  React.useEffect(() => {
    onDirtyChange(unsaved);
    return () => onDirtyChange(false);
  }, [unsaved, onDirtyChange]);

  function submit() {
    const url = `/api/notes/${note.id}`;
    void save(
      (limit) => edit.save({ url, toBody: bodyFrom, load: () => apiFetch<Note>(url), limit }),
      { name: edit.form.title.trim(), message: "Saved" },
    );
  }

  return (
    <form
      ref={formRef}
      tabIndex={-1}
      noValidate
      aria-label="Edit item"
      className="outline-none"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <fieldset role="none" disabled={saving} className="min-w-0 space-y-4">
        {fields._root ? <Notice tone="danger">{fields._root}</Notice> : null}
        <NoteClashes edit={edit} />
        <NoteFields form={edit.form} patch={edit.patch} errors={fields} titleRef={titleRef} />
        <div className="flex flex-col-reverse gap-2 tablet:flex-row tablet:justify-end">
          <Button
            type="button"
            variant="secondary"
            onClick={() => (edit.dirty ? setDiscarding(true) : onDone())}
          >
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            Save
          </Button>
        </div>
      </fieldset>
      <p aria-live="polite" className="sr-only">
        {saving ? "Saving…" : ""}
      </p>
      <DiscardDialog open={discarding} onOpenChange={setDiscarding} onDiscard={onDone} />
    </form>
  );
}
