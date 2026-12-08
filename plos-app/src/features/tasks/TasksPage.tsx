"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { AiBadge, FilterChip } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { TaskRow } from "@/components/ui/list-row";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { Notice } from "@/components/ui/notice";
import { EmptyState } from "@/components/ui/states";
import { TabLinks } from "@/components/ui/tabs";
import { notify, notifyUndo } from "@/components/ui/toast";
import { formatRelativeDay, todayIst } from "@/lib/dates";
import { ApiError, apiFetch, newIdempotencyKey } from "@/lib/query";
import { DUE_GROUP_LABELS, dueGroup, type DueGroup, type TaskView } from "@/lib/tasks";
import { TaskDetailSheet } from "./TaskDetailSheet";
import { TaskFormFields, bodyFromForm, formFromTask, useFormOnOpen } from "./TaskForm";
import {
  usePillarOptions,
  useRefreshTasks,
  useTaskList,
  type PillarOption,
  type Task,
  type TaskFilters,
} from "./use-tasks";

const VIEW_LABELS: Record<TaskView, string> = {
  TODAY: "Today",
  WEEK: "Week",
  OVERDUE: "Overdue",
  INBOX: "Inbox",
  ALL: "All",
  DONE: "Done",
};

const EMPTY: Record<TaskView, { title: string; description: string }> = {
  TODAY: { title: "Nothing for today.", description: "Add a task, or plan one for today." },
  WEEK: { title: "Nothing due this week.", description: "Tasks due in the next 7 days show here." },
  OVERDUE: { title: "Nothing overdue.", description: "You're all caught up." },
  INBOX: { title: "Inbox is empty.", description: "Tasks with no date and no project land here." },
  ALL: { title: "No open tasks.", description: "Add your first task." },
  DONE: { title: "Nothing done yet.", description: "Completed tasks show here." },
};

const GROUP_ORDER: DueGroup[] = ["OVERDUE", "TODAY", "TOMORROW", "THIS_WEEK", "LATER", "NO_DATE"];
/** A completed row stays in place this long before moving to Done (DESIGN §8.4). */
const DONE_LINGER_MS = 2000;

function estimateLabel(minutes: number | null): string | undefined {
  if (!minutes) return undefined;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
}

function errorMessage(err: unknown): string {
  return err instanceof ApiError
    ? err.message
    : "Couldn't save. Check your connection and try again.";
}

/** Tasks (PRD §7.5, DESIGN §14.3). */
export function TasksPage({ view }: { view: TaskView }) {
  const refresh = useRefreshTasks();
  const pillars = usePillarOptions();
  const [filters, setFilters] = React.useState<TaskFilters>({});
  const list = useTaskList(view, filters);
  const [creating, setCreating] = React.useState(false);
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [doneIds, setDoneIds] = React.useState<Set<string>>(new Set());
  const [why, setWhy] = React.useState<{ title: string; reason: string | null } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const today = todayIst();
  const pillarById = new Map((pillars.data ?? []).map((p) => [p.id, p]));

  const markDone = (id: string, on: boolean) =>
    setDoneIds((cur) => {
      const next = new Set(cur);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  async function complete(task: Pick<Task, "id" | "title">) {
    setError(null);
    markDone(task.id, true);
    try {
      const { nextTask } = await apiFetch<{ nextTask: Task | null }>(
        `/api/tasks/${task.id}/complete`,
        { method: "POST" },
      );
      const repeat = nextTask?.dueDate ?? nextTask?.plannedFor;
      notifyUndo(
        repeat ? `Done. Next one ${formatRelativeDay(repeat, today).toLowerCase()}` : "Done",
        () => void uncomplete(task.id),
      );
      setTimeout(() => {
        void refresh().then(() => markDone(task.id, false));
      }, DONE_LINGER_MS);
    } catch (err) {
      markDone(task.id, false);
      setError(errorMessage(err));
    }
  }

  async function uncomplete(id: string) {
    try {
      await apiFetch(`/api/tasks/${id}/uncomplete`, { method: "POST" });
      markDone(id, false);
      await refresh();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function undoAi(task: Task) {
    setError(null);
    try {
      await apiFetch(`/api/ai-actions/${task.aiBadge!.actionId}/undo`, { method: "POST" });
      notify(`Removed '${task.title}'`);
      await refresh();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function showWhy(task: Task) {
    try {
      const action = await apiFetch<{ reason: string | null }>(
        `/api/ai-actions/${task.aiBadge!.actionId}`,
      );
      setWhy({ title: task.title, reason: action.reason });
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  function row(task: Task) {
    const done = task.completedAt !== null || doneIds.has(task.id);
    const pillar: PillarOption | undefined = task.pillarId
      ? pillarById.get(task.pillarId)
      : undefined;
    const dueDay =
      task.dueDate ?? (task.plannedFor && task.plannedFor >= today ? task.plannedFor : null);
    return (
      <TaskRow
        key={task.id}
        title={task.title}
        done={done}
        onToggle={(on) => void (on ? complete(task) : uncomplete(task.id))}
        onOpen={() => setOpenId(task.id)}
        dueLabel={dueDay ? formatRelativeDay(dueDay, today) : undefined}
        overdue={task.isOverdue}
        pillar={pillar?.key}
        pillarName={pillar?.name}
        context={
          [
            task.project?.title,
            task.subtaskCounts.total
              ? `${task.subtaskCounts.done}/${task.subtaskCounts.total} subtasks`
              : null,
          ]
            .filter(Boolean)
            .join(" · ") || undefined
        }
        estimate={estimateLabel(task.estimateMin)}
        priority={task.priority}
        aiCreated={task.source === "AI" || task.source === "REVIEW"}
        actions={
          task.aiBadge ? (
            <Menu>
              <MenuTrigger asChild>
                <AiBadge aria-label={`'${task.title}' was created by AI. Why this or undo`} />
              </MenuTrigger>
              <MenuContent>
                <MenuItem onSelect={() => void showWhy(task)}>Why this?</MenuItem>
                <MenuItem destructive onSelect={() => void undoAi(task)}>
                  Undo
                </MenuItem>
              </MenuContent>
            </Menu>
          ) : undefined
        }
      />
    );
  }

  const tasks = list.data?.pages.flatMap((p) => p.items) ?? [];
  const groups =
    view === "DONE"
      ? [{ key: "DONE", label: null as string | null, items: tasks }]
      : GROUP_ORDER.map((g) => ({
          key: g,
          label: DUE_GROUP_LABELS[g],
          items: tasks.filter((t) => dueGroup(t.dueDate, t.plannedFor, today) === g),
        })).filter((g) => g.items.length > 0);

  return (
    <div className="mx-auto max-w-[720px] space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-title font-semibold">Tasks</h1>
        <Button onClick={() => setCreating(true)}>
          <Plus aria-hidden="true" />
          New task
        </Button>
      </div>

      <TabLinks
        label="Task views"
        activeHref={`/tasks?view=${view}`}
        tabs={(Object.keys(VIEW_LABELS) as TaskView[]).map((v) => ({
          href: `/tasks?view=${v}`,
          label: VIEW_LABELS[v],
        }))}
      />

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filters">
        <FilterChip
          selected={filters.source === "AI"}
          onClick={() =>
            setFilters((f) => ({ ...f, source: f.source === "AI" ? undefined : "AI" }))
          }
        >
          AI-created
        </FilterChip>
        {(pillars.data ?? []).map((p) => (
          <FilterChip
            key={p.id}
            selected={filters.pillarId === p.id}
            onClick={() =>
              setFilters((f) => ({ ...f, pillarId: f.pillarId === p.id ? undefined : p.id }))
            }
          >
            {p.name}
          </FilterChip>
        ))}
      </div>

      {error ? <Notice tone="danger">{error}</Notice> : null}

      <QueryRegion
        query={list}
        loadingLabel="Loading tasks"
        isEmpty={(data) => data.pages.every((p) => p.items.length === 0)}
        empty={
          <EmptyState
            title={EMPTY[view].title}
            description={
              filters.pillarId || filters.source
                ? "Nothing matches these filters."
                : EMPTY[view].description
            }
            action={
              view === "DONE" ? undefined : (
                <Button onClick={() => setCreating(true)}>New task</Button>
              )
            }
          />
        }
      >
        {() => (
          <div className="space-y-4">
            {groups.map((g) => (
              <section key={g.key} aria-label={g.label ?? "Done"}>
                {g.label ? (
                  <h2 className="mb-1 text-eyebrow font-semibold uppercase text-ink-muted">
                    {g.label}
                  </h2>
                ) : null}
                <ul aria-label={g.label ? `${g.label} tasks` : "Done tasks"}>{g.items.map(row)}</ul>
              </section>
            ))}
            {list.hasNextPage ? (
              <Button
                variant="secondary"
                loading={list.isFetchingNextPage}
                onClick={() => void list.fetchNextPage()}
              >
                Load more
              </Button>
            ) : null}
          </div>
        )}
      </QueryRegion>

      <NewTaskDialog open={creating} onOpenChange={setCreating} view={view} />
      <TaskDetailSheet
        taskId={openId}
        onClose={() => setOpenId(null)}
        onComplete={(task) => {
          setOpenId(null);
          void complete(task);
        }}
      />
      <Dialog
        open={why !== null}
        onOpenChange={(open) => !open && setWhy(null)}
        title="Why this task?"
        footer={<Button onClick={() => setWhy(null)}>Close</Button>}
      >
        <p className="text-body">
          {why?.reason ?? "PLOS created this task from your conversation or check-in."}
        </p>
      </Dialog>
    </div>
  );
}

function NewTaskDialog({
  open,
  onOpenChange,
  view,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  view: TaskView;
}) {
  const refresh = useRefreshTasks();
  const [form, patch] = useFormOnOpen(open, () => formFromTask(null, { today: view === "TODAY" }));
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
