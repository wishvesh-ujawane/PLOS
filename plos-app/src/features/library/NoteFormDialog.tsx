"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ClashNotices, sayDay, wordsFor } from "@/components/ui/clash-notice";
import { Dialog } from "@/components/ui/dialog";
import { Field, SegmentedControl } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { useDialogSave } from "@/components/ui/use-dialog-save";
import { useEditForm } from "@/components/ui/use-synced-form";
import { usePillarOptions } from "@/features/tasks/use-tasks";
import { NOTE_KIND_LABELS, NOTE_KINDS, NOTE_TITLE_MAX, type NoteKind } from "@/lib/notes";
import { plainPreview } from "@/lib/note-format";
import { apiFetch, refreshAfter } from "@/lib/query";
import type { Note } from "./use-notes";

/** An Inbox item being turned into a Library item (FR-LIB-03). */
export interface NoteSource {
  id: string;
  content: string;
}

interface NoteForm {
  kind: NoteKind;
  title: string;
  body: string;
  url: string;
  pillarId: string;
  options: string;
  reasoning: string;
  expected: string;
  reviewOn: string;
  useWithAi: boolean;
}

function formFrom(n: Note | null, source?: NoteSource | null): NoteForm {
  const text = source?.content ?? "";
  const firstLine = plainPreview(text.trim().split("\n")[0] ?? "").trim();
  // A short single line is all title; anything more is kept word for word as the text.
  const onlyTitle = text.trim() === firstLine && firstLine.length <= NOTE_TITLE_MAX;
  return {
    kind: n?.kind ?? "NOTE",
    title: n?.title ?? firstLine.slice(0, NOTE_TITLE_MAX).replace(/[\uD800-\uDBFF]$/, ""),
    body: n?.body ?? (onlyTitle ? "" : text),
    url: n?.url ?? "",
    pillarId: n?.pillarId ?? "",
    options: n?.options ?? "",
    reasoning: n?.reasoning ?? "",
    expected: n?.expected ?? "",
    reviewOn: n?.reviewOn ?? "",
    useWithAi: n?.useWithAi ?? true,
  };
}

function bodyFrom(form: NoteForm) {
  const decision = form.kind === "DECISION";
  return {
    kind: form.kind,
    title: form.title,
    body: form.body,
    url: form.url,
    pillarId: form.pillarId || null,
    options: decision ? form.options : null,
    reasoning: decision ? form.reasoning : null,
    expected: decision ? form.expected : null,
    reviewOn: decision ? form.reviewOn || null : null,
    useWithAi: form.useWithAi,
  };
}

const BODY_LABELS: Record<NoteKind, string> = {
  NOTE: "Note",
  DECISION: "What you decided",
  RESOURCE: "Why it's worth keeping",
};

/** New, edit, or "from the Inbox" (PRD FR-LIB-01..03, DESIGN §14.9a). */
export function NoteFormDialog({
  open,
  onOpenChange,
  note,
  source,
  onDelete,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  note?: Note | null;
  source?: NoteSource | null;
  onDelete?: (note: Note) => void;
  onSaved?: () => void;
}) {
  const client = useQueryClient();
  const pillars = usePillarOptions();
  const edit = useEditForm(open, note, (n) => formFrom(n, source));
  const { form, patch, dirty } = edit;
  const { fields, saving, save } = useDialogSave({
    open,
    onClose: () => onOpenChange(false),
    refresh: () => refreshAfter(client, "notes"),
  });

  function submit() {
    const name = form.title.trim();
    void save(
      (limit, keyFor) => {
        if (!note) {
          const fields = bodyFrom(form);
          const body = source ? { to: "NOTE", fields } : fields;
          return apiFetch(source ? `/api/inbox/${source.id}/convert` : "/api/notes", {
            method: "POST",
            body,
            idempotencyKey: keyFor(body),
            signal: limit,
          });
        }
        const url = `/api/notes/${note.id}`;
        const load = () => apiFetch<Note>(url);
        return edit.save({ url, toBody: bodyFrom, load, limit });
      },
      { name, message: note ? "Saved" : "Added to the Library", ...(onSaved ? { onSaved } : {}) },
    );
  }

  const decision = form.kind === "DECISION";

  return (
    <Dialog
      open={open}
      busy={saving}
      onOpenChange={onOpenChange}
      title={note ? "Edit Library item" : "New Library item"}
      dirty={dirty}
      footer={
        <>
          {note && onDelete ? (
            <Button variant="destructive-ghost" onClick={() => onDelete(note)}>
              <Trash2 aria-hidden="true" />
              Delete
            </Button>
          ) : null}
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={saving} onClick={submit}>
            {note ? "Save" : "Add to Library"}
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
        <ClashNotices
          edit={edit}
          describe={wordsFor<NoteForm>({
            kind: ["Type", (kind) => NOTE_KIND_LABELS[kind]],
            title: "Title",
            body: "Text",
            url: "Link",
            pillarId: ["Pillar", (id) => (id ? pillars.data?.find((p) => p.id === id)?.name : "")],
            options: "Options",
            reasoning: "Reasoning",
            expected: "Expected outcome",
            reviewOn: ["Review on", sayDay],
            useWithAi: ["AI", (on) => (on ? "Allowed" : "Not allowed")],
          })}
        />
        <SegmentedControl
          label="Type"
          value={form.kind}
          onChange={(kind) => patch({ kind })}
          options={NOTE_KINDS.map((k) => ({ value: k, label: NOTE_KIND_LABELS[k] }))}
        />
        <Field label={decision ? "Decision" : "Title"} error={fields.title}>
          {(p) => (
            <Input
              {...p}
              value={form.title}
              maxLength={NOTE_TITLE_MAX}
              onChange={(e) => patch({ title: e.target.value })}
            />
          )}
        </Field>
        {form.kind === "RESOURCE" ? (
          <Field label="Link" optional error={fields.url}>
            {(p) => (
              <Input
                {...p}
                type="url"
                inputMode="url"
                placeholder="https://"
                value={form.url}
                onChange={(e) => patch({ url: e.target.value })}
              />
            )}
          </Field>
        ) : null}
        <Field label={BODY_LABELS[form.kind]} optional error={fields.body}>
          {(p) => (
            <Textarea
              {...p}
              rows={decision ? 3 : 8}
              value={form.body}
              onChange={(e) => patch({ body: e.target.value })}
            />
          )}
        </Field>
        {decision ? (
          <>
            {(
              [
                ["options", "Other options you had"],
                ["reasoning", "Why this one"],
                ["expected", "What you expect to happen"],
              ] as const
            ).map(([key, label]) => (
              <Field key={key} label={label} optional error={fields[key]}>
                {(p) => (
                  <Textarea
                    {...p}
                    rows={2}
                    value={form[key]}
                    onChange={(e) => patch({ [key]: e.target.value })}
                  />
                )}
              </Field>
            ))}
            <Field
              label="Review on"
              optional
              hint="The day to check whether it worked out."
              error={fields.reviewOn}
            >
              {(p) => (
                <Input
                  {...p}
                  type="date"
                  value={form.reviewOn}
                  onChange={(e) => patch({ reviewOn: e.target.value })}
                />
              )}
            </Field>
          </>
        ) : null}
        <Field label="Pillar" optional error={fields.pillarId}>
          {(p) => (
            <Select
              {...p}
              value={form.pillarId}
              onChange={(e) => patch({ pillarId: e.target.value })}
            >
              <option value="">No pillar</option>
              {(pillars.data ?? []).map((pillar) => (
                <option key={pillar.id} value={pillar.id}>
                  {pillar.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            className="mt-1 size-4 accent-[var(--color-accent)]"
            checked={!form.useWithAi}
            onChange={(e) => patch({ useWithAi: !e.target.checked })}
          />
          <span className="text-body">
            Don&apos;t use with AI
            <span className="block text-small text-ink-muted">
              PLOS will leave this out when it answers from your Library.
            </span>
          </span>
        </label>
      </form>
    </Dialog>
  );
}
