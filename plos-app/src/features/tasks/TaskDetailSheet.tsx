"use client";

import * as React from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { changedFields, isEmpty } from "@/components/ui/changed-fields";
import { CHOOSE_FIRST, ClashNotice } from "@/components/ui/clash-notice";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { RoundCheck } from "@/components/ui/list-row";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { SkeletonText } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/states";
import { notify } from "@/components/ui/toast";
import { useSyncedForm } from "@/components/ui/use-synced-form";
import { ApiError, apiFetch, newIdempotencyKey } from "@/lib/query";
import { TaskFormFields, bodyFromForm, describeField, formFromTask } from "./TaskForm";
import { useRefreshTasks, useTask, type TaskDetail } from "./use-tasks";

function errorFields(err: unknown): Record<string, string> {
  if (err instanceof ApiError) return err.fields ?? { _root: err.message };
  return { _root: "Couldn't save. Check your connection and try again." };
}

/**
 * Task details (DESIGN §14.3): a side panel on desktop, a sheet on mobile. It stays
 * open while the task refreshes; closing with unsaved edits asks first.
 */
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
  const [dirty, setDirty] = React.useState(false);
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
      dirty={dirty}
    >
      {task.data ? (
        <TaskEditor
          key={task.data.id}
          task={task.data}
          onClose={onClose}
          onComplete={onComplete}
          onDirtyChange={setDirty}
        />
      ) : task.error instanceof ApiError && task.error.status === 404 ? (
        <Notice tone="danger">This task doesn&apos;t exist or was deleted.</Notice>
      ) : task.isError ? (
        <ErrorState
          message="Couldn't load this task. Your data is safe. Try again."
          onRetry={() => void task.refetch()}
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
  onDirtyChange,
}: {
  task: TaskDetail;
  onClose: () => void;
  onComplete: (task: TaskDetail) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const refresh = useRefreshTasks();
  const { form, base, clashes, patch, dirty, choose, sending, committed } = useSyncedForm(
    formFromTask(task),
  );
  const [subtask, setSubtask] = React.useState("");
  const [fields, setFields] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const done = task.completedAt !== null;

  const unsaved = dirty || subtask.trim() !== "";
  React.useEffect(() => {
    onDirtyChange(unsaved);
    return () => onDirtyChange(false);
  }, [unsaved, onDirtyChange]);

  /** Sends only the fields edited here; one also changed elsewhere waits for a choice. */
  async function save(): Promise<boolean> {
    const edits = changedFields(form, base);
    for (const key of clashes) delete edits[key];
    if (isEmpty(edits)) {
      if (clashes.length > 0) setFields({ _root: CHOOSE_FIRST });
      return clashes.length === 0;
    }
    setSaving(true);
    setFields({});
    sending(edits);
    try {
      await apiFetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        body: changedFields(bodyFromForm({ ...base, ...edits }, task), bodyFromForm(base, task)),
      });
      committed(edits);
      await refresh();
      return true;
    } catch (err) {
      setFields(errorFields(err));
      return false;
    } finally {
      setSaving(false);
    }
  }

  /** Marking it done closes the sheet, so edits are saved first. */
  async function complete() {
    if (clashes.length > 0) return setFields({ _root: CHOOSE_FIRST });
    if (dirty && !(await save())) return;
    onComplete(task);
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
          void save().then((ok) => ok && notify("Saved"));
        }}
        className="space-y-4"
      >
        {clashes.map((key) => (
          <ClashNotice
            key={key}
            {...describeField(base, key)}
            onKeepMine={() => choose(key, "mine")}
            onUseOther={() => choose(key, "other")}
          />
        ))}
        <TaskFormFields form={form} onChange={patch} fields={fields} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={saving} disabled={!dirty}>
            Save changes
          </Button>
          {done ? null : (
            <Button
              type="button"
              variant="secondary"
              disabled={saving}
              onClick={() => void complete()}
            >
              Mark done
            </Button>
          )}
        </div>
      </form>

      <Subtasks task={task} title={subtask} setTitle={setSubtask} />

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

function Subtasks({
  task,
  title,
  setTitle,
}: {
  task: TaskDetail;
  title: string;
  setTitle: (title: string) => void;
}) {
  const refresh = useRefreshTasks();
  const [error, setError] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const [removing, setRemoving] = React.useState<string | null>(null);

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    setError(null);
    try {
      await action();
      await refresh();
      return true;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save. Try again.");
      return false;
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
    const added = await run(() =>
      apiFetch(`/api/tasks/${task.id}/subtasks`, {
        method: "POST",
        body: { title },
        idempotencyKey: newIdempotencyKey(),
      }),
    );
    // A failed add keeps what was typed (DESIGN §9.3).
    if (added) setTitle("");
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
