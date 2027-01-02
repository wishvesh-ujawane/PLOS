"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { History } from "lucide-react";
import { useToday } from "@/components/layout/use-today";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ChoiceControl, Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { useDialogSave } from "@/components/ui/use-dialog-save";
import { useEditForm, type Versioned } from "@/components/ui/use-synced-form";
import { addDays, formatDay } from "@/lib/dates";
import { pastReviews, SAME_AGAIN, type SameAgain } from "@/lib/notes";
import { ApiError, apiFetch, refreshAfter } from "@/lib/query";
import type { Note } from "./use-notes";

/** A longer reason would push the questions off the screen. */
const SHORT_REASONING = 300;

const ANSWERS = (Object.keys(SAME_AGAIN) as SameAgain[]).map((value) => ({
  value,
  label: SAME_AGAIN[value],
}));

interface ReviewForm {
  outcome: string;
  sameAgain: SameAgain | null;
  reviewOn: string;
}

const emptyForm = (): ReviewForm => ({ outcome: "", sameAgain: null, reviewOn: "" });

/** "Review it" on a decision (PRD FR-LIB-02, DESIGN §14.9a). */
export function ReviewDecision({ note, due }: { note: Note; due: boolean }) {
  // The version the open dialog saves on top of; null while it's closed.
  const [version, setVersion] = React.useState<string | null>(null);
  return (
    <>
      <Button variant={due ? "primary" : "ghost"} onClick={() => setVersion(note.updatedAt)}>
        <History aria-hidden="true" />
        Review it
      </Button>
      <ReviewDialog note={note} version={version} onVersion={setVersion} />
    </>
  );
}

function ReviewDialog({
  note,
  version,
  onVersion,
}: {
  note: Note;
  version: string | null;
  onVersion: (version: string | null) => void;
}) {
  const client = useQueryClient();
  const today = useToday();
  const open = version !== null;
  const close = () => onVersion(null);
  const { form, patch, dirty } = useEditForm<ReviewForm, Versioned>(open, null, emptyForm);
  const { fields, saving, save } = useDialogSave({
    open,
    onClose: close,
    refresh: () => refreshAfter(client, "notes"),
  });
  const formRef = React.useRef<HTMLFormElement>(null);
  // A short form: focus goes to the first answer to fix (DESIGN §9.3).
  React.useEffect(() => {
    if (saving) return;
    formRef.current
      ?.querySelector<HTMLElement>('[aria-invalid="true"], fieldset[aria-describedby] input')
      ?.focus();
  }, [fields, saving]);
  const reasoning =
    note.reasoning && note.reasoning.length <= SHORT_REASONING ? note.reasoning : null;

  function submit() {
    void save(
      async (limit, keyFor) => {
        const body = { ...form, reviewOn: form.reviewOn || null, expectedUpdatedAt: version };
        try {
          return await apiFetch(`/api/notes/${note.id}/review`, {
            method: "POST",
            body,
            idempotencyKey: keyFor(body),
            signal: limit,
          });
        } catch (err) {
          // Changed somewhere else: saving again adds the review to the newer item.
          if (err instanceof ApiError && err.code === "CONFLICT") {
            onVersion((await apiFetch<Note>(`/api/notes/${note.id}`)).updatedAt);
          }
          throw err;
        }
      },
      { name: note.title, message: "Review saved" },
    );
  }

  return (
    <Dialog
      open={open}
      busy={saving}
      onOpenChange={(next) => !next && close()}
      title="Review this decision"
      description={note.title}
      dirty={dirty}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button loading={saving} onClick={submit}>
            Save review
          </Button>
        </>
      }
    >
      <form
        ref={formRef}
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {fields._root ? <Notice tone="danger">{fields._root}</Notice> : null}
        {note.expected || reasoning ? (
          <dl className="space-y-3 rounded-md bg-surface-sunken p-3">
            <Recalled term="What you expected" text={note.expected} />
            <Recalled term="Why this one" text={reasoning} />
          </dl>
        ) : null}
        <Field label="What happened?" error={fields.outcome}>
          {(p) => (
            <Textarea
              {...p}
              aria-required
              rows={4}
              value={form.outcome}
              onChange={(e) => patch({ outcome: e.target.value })}
            />
          )}
        </Field>
        <ChoiceControl
          label="Would you decide the same again?"
          options={ANSWERS}
          value={form.sameAgain}
          onChange={(sameAgain) => patch({ sameAgain })}
          {...(fields.sameAgain ? { error: fields.sameAgain } : {})}
        />
        <Field
          label="Review again on"
          optional
          hint="Leave empty if you don't need to look again."
          error={fields.reviewOn}
        >
          {(p) => (
            <Input
              {...p}
              type="date"
              min={addDays(today, 1)}
              value={form.reviewOn}
              onChange={(e) => patch({ reviewOn: e.target.value })}
            />
          )}
        </Field>
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Dialog>
  );
}

function Recalled({ term, text }: { term: string; text: string | null }) {
  return text ? (
    <div className="space-y-1">
      <dt className="text-small font-semibold text-ink-muted">{term}</dt>
      <dd className="whitespace-pre-wrap break-words text-body">{text}</dd>
    </div>
  ) : null;
}

/** What happened at each review, newest first. */
export function PastReviews({ outcome }: { outcome: string | null }) {
  const today = useToday();
  const headingId = React.useId();
  const reviews = pastReviews(outcome);
  if (reviews.length === 0) return null;
  return (
    <section aria-labelledby={headingId} className="space-y-3 border-t border-line pt-4">
      <h3 id={headingId} className="text-small font-semibold text-ink-muted">
        Past reviews
      </h3>
      <ul className="space-y-4">
        {reviews.map((review, index) => (
          // Counted from the oldest, which keeps its place when a review is added.
          <li key={reviews.length - index} className="space-y-1 border-l-2 border-line pl-3">
            {review.on ? (
              <h4 className="text-small font-semibold">
                {formatDay(review.on, { today })} · Same again: {review.sameAgain}
              </h4>
            ) : null}
            <p className="whitespace-pre-wrap break-words text-body">{review.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
