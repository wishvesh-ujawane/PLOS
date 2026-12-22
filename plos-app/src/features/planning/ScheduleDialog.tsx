"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { useFormOnOpen } from "@/features/tasks/TaskForm";
import { roundUp } from "@/lib/planning";
import { ApiError } from "@/lib/query";
import { fromTimeInput, toTimeInput } from "./timeline";

/** "Schedule" from a task's menu (FR-PLN-05): pick a start and a length. */
export function ScheduleDialog({
  open,
  onOpenChange,
  taskTitle,
  suggestion,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  taskTitle: string;
  /** First free time that fits, if any. */
  suggestion: { startMin: number; minutes: number };
  onSubmit: (startMin: number, endMin: number) => Promise<void>;
}) {
  const [form, patch, dirty] = useFormOnOpen(open, () => ({
    start: toTimeInput(suggestion.startMin),
    minutes: String(suggestion.minutes),
  }));
  const [error, setError] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);

  async function submit() {
    const startMin = fromTimeInput(form.start);
    const minutes = roundUp(Number(form.minutes) || 0);
    if (startMin === null) return setError({ start: "Enter a start time." });
    if (minutes < 5) return setError({ minutes: "Use 5 minutes or more." });
    if (startMin + minutes > 1440) return setError({ minutes: "It has to end by midnight." });
    setSaving(true);
    setError({});
    try {
      await onSubmit(startMin, startMin + minutes);
      onOpenChange(false);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? (err.fields ?? { _root: err.message })
          : { _root: "Couldn't schedule it. Try again." },
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Schedule '${taskTitle}'`}
      dirty={dirty}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={saving} onClick={() => void submit()}>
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
          void submit();
        }}
      >
        {error._root ? <Notice tone="danger">{error._root}</Notice> : null}
        <div className="grid gap-4 tablet:grid-cols-2">
          <Field label="Start" error={error.start ?? error.startMin}>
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
          <Field label="Minutes" error={error.minutes ?? error.endMin}>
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
