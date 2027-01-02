"use client";

import * as React from "react";
import { ClashNotices, sayDay, wordsFor } from "@/components/ui/clash-notice";
import { Field, SegmentedControl } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import type { FieldErrors } from "@/components/ui/use-dialog-save";
import { usePillarOptions } from "@/features/tasks/use-tasks";
import { NOTE_KIND_LABELS, NOTE_KINDS, NOTE_TITLE_MAX } from "@/lib/notes";
import { BODY_LABELS, DECISION_FIELDS, showsLink, type NoteForm } from "./note-form";

/** The fields of a Library item, for the new-item dialog and for editing it in place. */
export function NoteFields({
  form,
  patch,
  errors,
  titleRef,
}: {
  form: NoteForm;
  patch: (changes: Partial<NoteForm>) => void;
  errors: FieldErrors;
  titleRef?: React.Ref<HTMLInputElement>;
}) {
  const pillars = usePillarOptions();
  const decision = form.kind === "DECISION";
  return (
    <>
      <SegmentedControl
        label="Type"
        className="[&>div]:flex-wrap"
        value={form.kind}
        onChange={(kind) => patch({ kind })}
        options={NOTE_KINDS.map((k) => ({ value: k, label: NOTE_KIND_LABELS[k] }))}
      />
      <Field label={decision ? "Decision" : "Title"} error={errors.title}>
        {(p) => (
          <Input
            {...p}
            ref={titleRef}
            value={form.title}
            maxLength={NOTE_TITLE_MAX}
            onChange={(e) => patch({ title: e.target.value })}
          />
        )}
      </Field>
      {showsLink(form.kind, errors.url) ? (
        <Field label="Link" optional error={errors.url}>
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
      <Field label={BODY_LABELS[form.kind]} optional error={errors.body}>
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
          {DECISION_FIELDS.map(([key, label]) => (
            <Field key={key} label={label} optional error={errors[key]}>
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
            error={errors.reviewOn}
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
      <Field label="Pillar" optional error={errors.pillarId}>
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
            PLOS will leave this out when it answers from your Library, except where an earlier chat
            reply already quoted it: that stays in the chat, and the AI can still see it there.
          </span>
        </span>
      </label>
    </>
  );
}

/** "This was also changed somewhere else", in the words of the form. */
export function NoteClashes({
  edit,
}: {
  edit: React.ComponentProps<typeof ClashNotices<NoteForm>>["edit"];
}) {
  const pillars = usePillarOptions();
  return (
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
  );
}
