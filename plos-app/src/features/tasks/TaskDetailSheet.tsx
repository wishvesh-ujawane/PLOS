"use client";

import * as React from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { RoundCheck } from "@/components/ui/list-row";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { SkeletonText } from "@/components/ui/skeleton";
import { notify } from "@/components/ui/toast";
import { ApiError, apiFetch, newIdempotencyKey } from "@/lib/query";
import { TaskFormFields, bodyFromForm, formFromTask, type TaskFormValues } from "./TaskForm";
import { useRefreshTasks, useTask, type TaskDetail } from "./use-tasks";

function errorFields(err: unknown): Record<string, string> {
  if (err instanceof ApiError) return err.fields ?? { _root: err.message };
  return { _root: "Couldn't save. Check your connection and try again." };
}

/** Task details (DESIGN §14.3): a side panel on desktop, a sheet on mobile. */
export function TaskDetailSheet({
  taskId,
  onClose,
  onComplete,
}: {
  taskId: string | null;
  onClose: () => void;
  onComplete: (task: TaskDetail) => void;
}) {
  const task = useTask(taskId);
  const [isDesktop, setIsDesktop] = React.useState(true);
  React.useEffect(() => {
    const query = window.matchMedia("(min-width: 768px)");
    const update = () => setIsDesktop(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  return (
    <Sheet
      open={taskId !== null}
      onOpenChange={(open) => !open && onClose()}
      title={task.data?.title ?? "Task"}
      side={isDesktop ? "right" : "bottom"}
    >
      {task.isError ? (
        <Notice tone="danger">This task doesn&apos;t exist or was deleted.</Notice>
      ) : task.data ? (
        <TaskEditor
          key={task.data.updatedAt}
          task={task.data}
          onClose={onClose}
          onComplete={onComplete}
        />
      ) : (
        <SkeletonText lines={6} />
      )}
    </Sheet>
  );
}

function TaskEditor({
  task,
  onClose,
  onComplete,
}: {
  task: TaskDetail;
  onClose: () => void;
  onComplete: (task: TaskDetail) => void;
}) {
  const refresh = useRefreshTasks();
  const [form, setForm] = React.useState<TaskFormValues>(() => formFromTask(task));
  const [fields, setFields] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const dirty = JSON.stringify(form) !== JSON.stringify(formFromTask(task));
  const done = task.completedAt !== null;

  async function save() {
    setSaving(true);
    setFields({});
    try {
      await apiFetch(`/api/tasks/${task.id}`, { method: "PATCH", body: bodyFromForm(form, task) });
      await refresh();
      notify("Saved");
    } catch (err) {
      setFields(errorFields(err));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    setDeleting(true);
    try {
      await apiFetch(`/api/tasks/${task.id}`, { method: "DELETE" });
      setConfirmDelete(false);
      onClose();
      await refresh();
      notify("Task deleted");
    } catch (err) {
      setFields(errorFields(err));
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        className="space-y-4"
      >
        <TaskFormFields
          form={form}
          onChange={(p) => setForm((f) => ({ ...f, ...p }))}
          fields={fields}
        />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={saving} disabled={!dirty}>
            Save changes
          </Button>
          {done ? null : (
            <Button type="button" variant="secondary" onClick={() => onComplete(task)}>
              Mark done
            </Button>
          )}
        </div>
      </form>

      <Subtasks task={task} />

      <div className="border-t border-line pt-4">
        <Button variant="destructive-ghost" onClick={() => setConfirmDelete(true)}>
          <Trash2 aria-hidden="true" />
          Delete task
        </Button>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete '${task.title}'?`}
        description="Its subtasks are deleted too. This can't be undone."
        confirmLabel="Delete"
        loading={deleting}
        onConfirm={() => void remove()}
      />
    </div>
  );
}

function Subtasks({ task }: { task: TaskDetail }) {
  const refresh = useRefreshTasks();
  const [title, setTitle] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const [removing, setRemoving] = React.useState<string | null>(null);

  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save. Try again.");
    }
  }

  async function removeSubtask(id: string) {
    setRemoving(id);
    await run(() => apiFetch(`/api/subtasks/${id}`, { method: "DELETE" }));
    setRemoving(null);
  }

  async function add() {
    if (!title.trim()) {
      setError("Enter a subtask.");
      return;
    }
    setAdding(true);
    await run(() =>
      apiFetch(`/api/tasks/${task.id}/subtasks`, {
        method: "POST",
        body: { title },
        idempotencyKey: newIdempotencyKey(),
      }),
    );
    setTitle("");
    setAdding(false);
  }

  return (
    <section aria-labelledby="subtasks-heading" className="space-y-2">
      <h3 id="subtasks-heading" className="text-subheading font-semibold">
        Subtasks
      </h3>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {task.subtasks.length === 0 ? (
        <p className="text-small text-ink-muted">No subtasks yet.</p>
      ) : (
        <ul aria-label="Subtasks">
          {task.subtasks.map((s) => (
            <li
              key={s.id}
              className="flex items-center gap-1 border-t border-line first:border-t-0"
            >
              <RoundCheck
                checked={s.completedAt !== null}
                label={`Mark '${s.title}' ${s.completedAt ? "not done" : "done"}`}
                onChange={(completed) =>
                  void run(() =>
                    apiFetch(`/api/subtasks/${s.id}`, { method: "PATCH", body: { completed } }),
                  )
                }
              />
              <span
                className={
                  s.completedAt
                    ? "flex-1 text-body text-ink-muted line-through"
                    : "flex-1 text-body"
                }
              >
                {s.title}
              </span>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Delete subtask '${s.title}'`}
                loading={removing === s.id}
                onClick={() => void removeSubtask(s.id)}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form
        noValidate
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <Input
          aria-label="New subtask"
          placeholder="Add a subtask"
          value={title}
          maxLength={200}
          onChange={(e) => setTitle(e.target.value)}
        />
        <Button type="submit" variant="secondary" loading={adding}>
          Add
        </Button>
      </form>
    </section>
  );
}
