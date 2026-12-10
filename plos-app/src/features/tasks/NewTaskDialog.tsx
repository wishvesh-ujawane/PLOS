"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { notify } from "@/components/ui/toast";
import { ApiError, apiFetch, newIdempotencyKey } from "@/lib/query";
import {
  TaskFormFields,
  bodyFromForm,
  formFromTask,
  useFormOnOpen,
  type TaskFormValues,
} from "./TaskForm";
import { useRefreshTasks } from "./use-tasks";

function errorMessage(err: unknown): string {
  return err instanceof ApiError
    ? err.message
    : "Couldn't save. Check your connection and try again.";
}

/** New task (API §7.5); defaults pre-fill e.g. the project or Add to Today. */
export function NewTaskDialog({
  open,
  onOpenChange,
  defaults = {},
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaults?: Partial<TaskFormValues>;
}) {
  const refresh = useRefreshTasks();
  const [form, patch] = useFormOnOpen(open, () => formFromTask(null, defaults));
  const [fields, setFields] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);
  const [key, setKey] = React.useState(newIdempotencyKey);
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setFields({});
      setKey(newIdempotencyKey());
    }
  }

  async function submit() {
    setSaving(true);
    setFields({});
    try {
      await apiFetch("/api/tasks", {
        method: "POST",
        body: bodyFromForm(form),
        idempotencyKey: key,
      });
      await refresh();
      notify(`Added '${form.title.trim()}'`);
      onOpenChange(false);
    } catch (err) {
      setFields(
        err instanceof ApiError
          ? (err.fields ?? { _root: err.message })
          : { _root: errorMessage(err) },
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="New task"
      dirty={form.title.trim() !== "" || form.notes.trim() !== ""}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={saving} onClick={() => void submit()}>
            Add task
          </Button>
        </>
      }
    >
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <TaskFormFields form={form} onChange={patch} fields={fields} />
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Dialog>
  );
}
