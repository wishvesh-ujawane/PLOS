"use client";

import * as React from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { changedFields, isEmpty } from "@/components/ui/changed-fields";
import { ClashNotices } from "@/components/ui/clash-notice";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { RoundCheck } from "@/components/ui/list-row";
import { Notice } from "@/components/ui/notice";
import { SkeletonText } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/states";
import { notify } from "@/components/ui/toast";
import {
  runSave,
  useBusyFocus,
  useIdempotencyKeys,
  type FieldErrors,
} from "@/components/ui/use-dialog-save";
import { saveEdit, useSyncedForm } from "@/components/ui/use-synced-form";
import { RelatedPanel } from "@/features/links/RelatedPanel";
import { ApiError, apiFetch } from "@/lib/query";
import { TaskFormFields, bodyFromForm, describeField, formFromTask } from "./TaskForm";
import { useRefreshTasks, useReloadTask, useTask, type TaskDetail } from "./use-tasks";

function errorFields(err: unknown): FieldErrors {
  if (err instanceof ApiError) return err.fields ?? { _root: err.message };
  return { _root: "Couldn't save. Check your connection and try again." };
}

/**
 * Task details (DESIGN §14.3), shown by `SplitView`: beside the list from 700 px, in a
 * sheet on a phone. It stays open while the task refreshes; unsaved edits are reported
 * through `onDirtyChange`, so leaving them asks first.
 */
export function TaskDetailContent({
  taskId,
  onClose,
  onComplete,
  onDirtyChange,
  hideRelated = false,
}: {
  taskId: string;
  /** The task was deleted. */
  onClose: () => void;
  onComplete: (task: TaskDetail) => void;
  onDirtyChange: (dirty: boolean) => void;
  /** Where following a related item would lose what is around the task. */
  hideRelated?: boolean;
}) {
  const task = useTask(taskId);
  if (task.data) {
    return (
      <TaskEditor
        key={task.data.id}
        task={task.data}
        onClose={onClose}
        onComplete={onComplete}
        onDirtyChange={onDirtyChange}
        hideRelated={hideRelated}
      />
    );
  }
  if (task.error instanceof ApiError && task.error.status === 404) {
    return <Notice tone="danger">This task doesn&apos;t exist or was deleted.</Notice>;
  }
  if (task.isError) {
    return (
      <ErrorState
        message="Couldn't load this task. Your data is safe. Try again."
        onRetry={() => void task.refetch()}
      />
    );
  }
  return <SkeletonText lines={6} />;
}

function TaskEditor({
  task,
  onClose,
  onComplete,
  onDirtyChange,
  hideRelated,
}: {
  task: TaskDetail;
  onClose: () => void;
  onComplete: (task: TaskDetail) => void;
  onDirtyChange: (dirty: boolean) => void;
  hideRelated: boolean;
}) {
  const refresh = useRefreshTasks();
  const reload = useReloadTask(task.id);
  const { state, form, base, clashes, patch, dirty, choose, sending, committed } = useSyncedForm(
    formFromTask(task),
  );
  const [held, setHeld] = React.useState(0);
  const [subtask, setSubtask] = React.useState("");
  const [subtaskWaits, setSubtaskWaits] = React.useState(false);
  // Read after a save, during which more can be typed.
  const typedSubtask = React.useRef("");
  const subtaskRef = React.useRef<HTMLInputElement>(null);
  const changeSubtask = (title: string) => {
    typedSubtask.current = title;
    setSubtask(title);
    setSubtaskWaits(false);
  };
  const [fields, setFields] = React.useState<FieldErrors>({});
  const [saving, setSaving] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const done = task.completedAt !== null;
  const formRef = React.useRef<HTMLFormElement>(null);
  useBusyFocus(saving, formRef);
  // Another task can be open by the time the server answers: it is never closed for this one.
  const onScreen = React.useRef(false);
  React.useEffect(() => {
    onScreen.current = true;
    return () => {
      onScreen.current = false;
    };
  }, []);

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
      if (clashes.length > 0) setHeld((n) => n + 1);
      return clashes.length === 0;
    }
    setSaving(true);
    setFields({});
    sending(edits);
    const outcome = await runSave({
      request: async (limit) =>
        (await saveEdit(state, task, {
          url: `/api/tasks/${task.id}`,
          toForm: (latest) => formFromTask(latest),
          toBody: bodyFromForm,
          load: reload,
          limit,
        })) === null,
      isCurrent: () => onScreen.current,
      refresh,
      tell: notify,
      name: task.title,
      onSaved: () => committed(edits),
      onFailed: setFields,
    });
    if (outcome === "held") setHeld((n) => n + 1);
    setSaving(false);
    return outcome === "saved";
  }

  /** A subtask that was typed but not added keeps the task open. */
  function keptForSubtask(): boolean {
    if (typedSubtask.current.trim() === "") return false;
    setSubtaskWaits(true);
    subtaskRef.current?.focus();
    return true;
  }

  /** Marking it done closes the sheet, so edits are saved first. */
  async function complete() {
    if (clashes.length > 0) return setHeld((n) => n + 1);
    if (keptForSubtask()) return;
    if (dirty && !(await save())) return;
    if (onScreen.current) return keptForSubtask() ? undefined : onComplete(task);
    try {
      await apiFetch(`/api/tasks/${task.id}/complete`, { method: "POST" });
      notify(`Done: '${task.title}'`);
      await refresh();
    } catch {
      notify(`Couldn't mark '${task.title}' done. Try again.`);
    }
  }

  async function remove() {
    setDeleting(true);
    try {
      await apiFetch(`/api/tasks/${task.id}`, { method: "DELETE" });
      setConfirmDelete(false);
      if (onScreen.current) onClose();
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
        ref={formRef}
        tabIndex={-1}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save().then((ok) => ok && onScreen.current && notify("Saved"));
        }}
        className="outline-none"
      >
        <fieldset role="none" disabled={saving} className="min-w-0 space-y-4">
          <ClashNotices edit={{ base, clashes, choose, held }} describe={describeField} />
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
        </fieldset>
        <p aria-live="polite" className="sr-only">
          {saving ? "Saving…" : ""}
        </p>
      </form>

      <Subtasks
        task={task}
        title={subtask}
        setTitle={changeSubtask}
        inputRef={subtaskRef}
        waits={subtaskWaits}
      />

      {hideRelated ? null : (
        <RelatedPanel type="task" id={task.id} className="border-t border-line pt-4" />
      )}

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
  inputRef,
  waits,
}: {
  task: TaskDetail;
  title: string;
  setTitle: (title: string) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  /** "Mark done" was pressed with a subtask typed but not added. */
  waits: boolean;
}) {
  const refresh = useRefreshTasks();
  const [error, setError] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const keyFor = useIdempotencyKeys();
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
    const added = await run(async () => {
      const url = `/api/tasks/${task.id}/subtasks`;
      const body = { title };
      await apiFetch(url, { method: "POST", body, idempotencyKey: keyFor([url, body]) });
      keyFor.reset();
    });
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
      {waits ? (
        <Notice tone="attention">
          This subtask isn&apos;t added yet. Add it or clear it, then mark the task done.
        </Notice>
      ) : null}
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
          ref={inputRef}
          aria-label="New subtask"
          placeholder="Add a subtask"
          value={title}
          readOnly={adding}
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
