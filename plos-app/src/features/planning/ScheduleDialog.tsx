"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { useDialogSave } from "@/components/ui/use-dialog-save";
import { useFormOnOpen } from "@/features/tasks/TaskForm";
import { roundUp } from "@/lib/planning";
import { fromTimeInput, toTimeInput } from "./timeline";

/** "Schedule" from a task's menu (FR-PLN-05): pick a start and a length. */
export function ScheduleDialog({
  open,
  onOpenChange,
  taskTitle,
  suggestion,
  refresh,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  taskTitle: string;
  /** First free time that fits, if any. */
  suggestion: { startMin: number; minutes: number };
  refresh: () => Promise<unknown>;
  /** `send`: pass it to the request, so it stops in time and is applied once. */
  onSubmit: (
    startMin: number,
    endMin: number,
    send: { signal: AbortSignal; keyFor: (details: unknown) => string },
  ) => Promise<unknown>;
}) {
  const [form, patch, dirty] = useFormOnOpen(open, () => ({
    start: toTimeInput(suggestion.startMin),
    minutes: String(suggestion.minutes),
  }));
  const { fields, saving, save, invalid } = useDialogSave({
    open,
    onClose: () => onOpenChange(false),
    refresh,
  });

  function submit() {
    const startMin = fromTimeInput(form.start);
    const minutes = roundUp(Number(form.minutes) || 0);
    if (startMin === null) return invalid({ start: "Enter a start time." });
    if (minutes < 5) return invalid({ minutes: "Use 5 minutes or more." });
    if (startMin + minutes > 1440) return invalid({ minutes: "It has to end by midnight." });
    void save<unknown>(
      (signal, keyFor) => onSubmit(startMin, startMin + minutes, { signal, keyFor }),
      {
        name: taskTitle,
        message: `Scheduled '${taskTitle}'`,
        otherwise: "Couldn't schedule it. Try again.",
      },
    );
  }

  return (
    <Dialog
      open={open}
      busy={saving}
      onOpenChange={onOpenChange}
      title={`Schedule '${taskTitle}'`}
      dirty={dirty}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={saving} onClick={submit}>
            Schedule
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
        <div className="grid gap-4 tablet:grid-cols-2">
          <Field label="Start" error={fields.start ?? fields.startMin}>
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
          <Field label="Minutes" error={fields.minutes ?? fields.endMin}>
            {(p) => (
              <Input
                {...p}
                type="number"
                inputMode="numeric"
                min={5}
                step={5}
                value={form.minutes}
                onChange={(e) => patch({ minutes: e.target.value })}
              />
            )}
          </Field>
        </div>
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Dialog>
  );
}
