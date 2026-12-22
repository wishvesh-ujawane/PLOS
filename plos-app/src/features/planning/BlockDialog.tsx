"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { changedFields } from "@/components/ui/changed-fields";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { useFormOnOpen } from "@/features/tasks/TaskForm";
import { BLOCK_KINDS, type BlockKind } from "@/lib/planning";
import { ApiError } from "@/lib/query";
import { KIND_META } from "./kinds";
import { fromTimeInput, toTimeInput } from "./timeline";

export interface BlockValues {
  title: string;
  kind: BlockKind;
  startMin: number;
  endMin: number;
  locked: boolean;
  movable: boolean;
  notes?: string | null;
}

interface FormState {
  title: string;
  kind: BlockKind;
  start: string;
  end: string;
  locked: boolean;
  movable: boolean;
  notes: string;
}

const toForm = (v: BlockValues): FormState => ({
  title: v.title,
  kind: v.kind,
  start: toTimeInput(v.startMin),
  end: toTimeInput(v.endMin),
  locked: v.locked,
  movable: v.movable,
  notes: v.notes ?? "",
});

/**
 * Add or edit a block (day or routine), DESIGN §8.26. "Change time…" uses it too.
 * An edit saves `changes`, only what differs from the block the dialog opened with.
 */
export function BlockDialog({
  open,
  onOpenChange,
  title,
  initial,
  submitLabel,
  withNotes = true,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  initial: BlockValues;
  submitLabel: string;
  withNotes?: boolean;
  onSubmit: (values: BlockValues, changes: Partial<BlockValues>) => Promise<void>;
}) {
  const [form, patch, dirty, seed] = useFormOnOpen(open, () => toForm(initial));
  const [fields, setFields] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setFields({});
  }

  async function submit() {
    const startMin = fromTimeInput(form.start);
    const endMin = fromTimeInput(form.end, true);
    if (startMin === null) return setFields({ startMin: "Enter a start time." });
    if (endMin === null || endMin <= startMin)
      return setFields({ endMin: "End after the start, on the same day." });
    setSaving(true);
    setFields({});
    try {
      const values = (f: FormState) => ({
        title: f.title,
        kind: f.kind,
        locked: f.locked,
        movable: f.locked ? false : f.movable,
        ...(withNotes ? { notes: f.notes } : {}),
      });
      const next = { ...values(form), startMin, endMin };
      await onSubmit(
        next,
        changedFields(next, {
          ...values(seed),
          startMin: fromTimeInput(seed.start),
          endMin: fromTimeInput(seed.end, true),
        }),
      );
      onOpenChange(false);
    } catch (err) {
      setFields(
        err instanceof ApiError
          ? (err.fields ?? { _root: err.message })
          : { _root: "Couldn't save. Check your connection and try again." },
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      dirty={dirty}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={saving} onClick={() => void submit()}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {fields._root ? <Notice tone="danger">{fields._root}</Notice> : null}
        <Field label="Title" error={fields.title}>
          {(p) => (
            <Input
              {...p}
              value={form.title}
              maxLength={200}
              onChange={(e) => patch({ title: e.target.value })}
            />
          )}
        </Field>
        <div className="grid gap-4 tablet:grid-cols-3">
          <Field label="Type" error={fields.kind}>
            {(p) => (
              <Select
                {...p}
                value={form.kind}
                onChange={(e) => patch({ kind: e.target.value as BlockKind })}
              >
                {BLOCK_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {KIND_META[k].label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Start" error={fields.startMin}>
            {(p) => (
              <Input
                {...p}
                type="time"
                step={300}
                value={form.start}
                onChange={(e) => patch({ start: e.target.value })}
              />
            )}
          </Field>
          <Field label="End" error={fields.endMin}>
            {(p) => (
              <Input
                {...p}
                type="time"
                step={300}
                value={form.end}
                onChange={(e) => patch({ end: e.target.value })}
              />
            )}
          </Field>
        </div>
        <fieldset className="space-y-2">
          <legend className="text-small font-semibold">Moving</legend>
          <label className="flex items-center gap-2 text-body">
            <input
              type="checkbox"
              className="size-4 accent-[var(--color-accent)]"
              checked={form.locked}
              onChange={(e) => patch({ locked: e.target.checked })}
            />
            Locked (never moved, by you or the AI)
          </label>
          <label className="flex items-center gap-2 text-body">
            <input
              type="checkbox"
              className="size-4 accent-[var(--color-accent)]"
              checked={!form.locked && form.movable}
              disabled={form.locked}
              onChange={(e) => patch({ movable: e.target.checked })}
            />
            The AI may move it when re-planning
          </label>
        </fieldset>
        {withNotes ? (
          <Field label="Notes" optional error={fields.notes}>
            {(p) => (
              <Textarea
                {...p}
                value={form.notes}
                onChange={(e) => patch({ notes: e.target.value })}
              />
            )}
          </Field>
        ) : null}
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Dialog>
  );
}
