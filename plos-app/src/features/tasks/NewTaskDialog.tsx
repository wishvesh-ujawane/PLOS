"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useDialogSave } from "@/components/ui/use-dialog-save";
import { apiFetch } from "@/lib/query";
import {
  TaskFormFields,
  bodyFromForm,
  formFromTask,
  useFormOnOpen,
  type TaskDefaults,
} from "./TaskForm";
import { useRefreshTasks } from "./use-tasks";

/** New task (API §7.5); defaults pre-fill e.g. the project or Add to Today. */
export function NewTaskDialog({
  open,
  onOpenChange,
  defaults = {},
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaults?: TaskDefaults;
}) {
  const refresh = useRefreshTasks();
  const [form, patch, dirty] = useFormOnOpen(open, () => formFromTask(null, defaults));
  const onClose = () => onOpenChange(false);
  const { fields, saving, save } = useDialogSave({ open, onClose, refresh });

  function submit() {
    const name = form.title.trim();
    void save(
      (limit, keyFor) =>
        apiFetch("/api/tasks", {
          method: "POST",
          body: bodyFromForm(form),
          idempotencyKey: keyFor(bodyFromForm(form)),
          signal: limit,
        }),
      { name, message: `Added '${name}'` },
    );
  }

  return (
    <Dialog
      open={open}
      busy={saving}
      onOpenChange={onOpenChange}
      title="New task"
      dirty={dirty}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={saving} onClick={submit}>
            Add task
          </Button>
        </>
      }
    >
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <TaskFormFields form={form} onChange={patch} fields={fields} />
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Dialog>
  );
}
