"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { ClashNotices, sayOnOff, wordsFor } from "@/components/ui/clash-notice";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { useDialogSave } from "@/components/ui/use-dialog-save";
import { useEditForm, type Versioned } from "@/components/ui/use-synced-form";
import { BLOCK_KINDS, type BlockKind } from "@/lib/planning";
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

/** A saved block being edited: where its changes go and how it is read again (API §3.5). */
export interface SavedBlock {
  record: BlockValues & Versioned;
  url: string;
  load: () => Promise<(BlockValues & Versioned) | undefined>;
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
 * An edit saves only what was changed, and asks when the same field was changed elsewhere.
 */
export function BlockDialog({
  open,
  onOpenChange,
  title,
  initial,
  saved,
  submitLabel,
  withNotes = true,
  refresh,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** What a new block starts with. */
  initial: BlockValues;
  /** The block being edited; null for a new one. */
  saved: SavedBlock | null;
  submitLabel: string;
  withNotes?: boolean;
  refresh: () => Promise<unknown>;
  /** `send`: pass it to the request, so it stops in time and is applied once. */
  onCreate?: (
    values: BlockValues,
    send: { signal: AbortSignal; idempotencyKey: string },
  ) => Promise<unknown>;
}) {
  const edit = useEditForm(open, saved?.record, (record) => toForm(record ?? initial));
  const { form, patch, dirty } = edit;
  const { fields, saving, save, invalid } = useDialogSave({
    open,
    onClose: () => onOpenChange(false),
    refresh,
  });

  const bodyFrom = (f: FormState) => ({
    title: f.title,
    kind: f.kind,
    startMin: fromTimeInput(f.start),
    endMin: fromTimeInput(f.end, true),
    locked: f.locked,
    movable: f.locked ? false : f.movable,
    ...(withNotes ? { notes: f.notes } : {}),
  });

  function submit() {
    const startMin = fromTimeInput(form.start);
    const endMin = fromTimeInput(form.end, true);
    if (startMin === null) return invalid({ startMin: "Enter a start time." });
    if (endMin === null || endMin <= startMin)
      return invalid({ endMin: "End after the start, on the same day." });
    const name = form.title.trim();
    void save<unknown>(
      async (limit, keyFor) => {
        if (saved) {
          return edit.save({ url: saved.url, toBody: bodyFrom, load: saved.load, limit });
        }
        const values = { ...bodyFrom(form), startMin, endMin };
        return onCreate?.(values, { signal: limit, idempotencyKey: keyFor(values) });
      },
      { name, message: saved ? "Saved" : `Added '${name}'` },
    );
  }

  return (
    <Dialog
      open={open}
      busy={saving}
      onOpenChange={onOpenChange}
      title={title}
      dirty={dirty}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={saving} onClick={submit}>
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
          submit();
        }}
      >
        {fields._root ? <Notice tone="danger">{fields._root}</Notice> : null}
        <ClashNotices
          edit={edit}
          describe={wordsFor<FormState>({
            title: "Title",
            kind: ["Type", (kind) => KIND_META[kind].label],
            start: "Start",
            end: "End",
            locked: ["Locked", sayOnOff],
            movable: ["The AI may move it", sayOnOff],
            notes: "Notes",
          })}
        />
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
