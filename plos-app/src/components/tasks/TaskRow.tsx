"use client";

import { useState } from "react";
import { Calendar, Star, Trash2, Pencil } from "lucide-react";
import { toast } from "sonner";
import Link from "next/link";
import { cn, formatDate } from "@/lib/utils";
import { useUpdateTask, useDeleteTask, type TaskListItem } from "@/hooks/useTasks";
import { PriorityBadge } from "./PriorityBadge";

interface Props {
  task: TaskListItem;
  onEdit: (task: TaskListItem) => void;
}

export function TaskRow({ task, onEdit }: Props) {
  const updateMut = useUpdateTask(task.id);
  const deleteMut = useDeleteTask();
  const [busy, setBusy] = useState(false);

  async function toggleComplete() {
    setBusy(true);
    try {
      await updateMut.mutateAsync({ completed: !task.completed });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleToday() {
    try {
      await updateMut.mutateAsync({ todayFlag: !task.todayFlag });
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function onDelete() {
    if (!confirm(`Delete "${task.title}"?`)) return;
    try {
      await deleteMut.mutateAsync(task.id);
      toast.success("Task deleted");
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  const overdue =
    !task.completed && task.dueDate && new Date(task.dueDate).getTime() < Date.now() - 86_400_000;

  return (
    <div
      className={cn(
        "group flex items-start gap-2 rounded-md border border-transparent px-2 py-2 transition hover:border-input hover:bg-surface-sunken/30",
        task.completed && "opacity-60",
      )}
    >
      <button
        type="button"
        onClick={toggleComplete}
        disabled={busy || updateMut.isPending}
        aria-label={task.completed ? "Mark incomplete" : "Mark complete"}
        className={cn(
          "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition",
          task.completed ? "border-primary bg-primary" : "border-input hover:border-primary",
        )}
      >
        {task.completed && (
          <svg
            viewBox="0 0 16 16"
            className="h-3 w-3 text-primary-foreground"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
          >
            <path d="M3 8.5l3 3 7-7" />
          </svg>
        )}
      </button>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-2">
          <span className={cn("text-sm", task.completed && "line-through")}>{task.title}</span>
          <PriorityBadge priority={task.priority} />
          {task.project && (
            <Link
              href={`/projects/${task.project.id}`}
              className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground hover:text-foreground"
            >
              {task.project.emoji && <span>{task.project.emoji}</span>}
              <span className="truncate max-w-48">{task.project.title}</span>
            </Link>
          )}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
          {task.dueDate && (
            <span className={cn("inline-flex items-center gap-1", overdue && "text-red-400")}>
              <Calendar className="h-3 w-3" />
              {formatDate(task.dueDate)}
            </span>
          )}
          {task._count.subtasks > 0 && <span>{task._count.subtasks} subtasks</span>}
          {task.notes && <span className="truncate max-w-[24rem]">{task.notes}</span>}
        </div>
      </div>

      <div className="flex items-center opacity-0 transition group-hover:opacity-100">
        <button
          type="button"
          onClick={toggleToday}
          aria-label={task.todayFlag ? "Remove from today" : "Add to today"}
          className={cn(
            "rounded-md p-1.5 text-muted-foreground hover:bg-surface-sunken hover:text-foreground",
            task.todayFlag && "text-amber-400 opacity-100",
          )}
        >
          <Star className={cn("h-3.5 w-3.5", task.todayFlag && "fill-current")} />
        </button>
        <button
          type="button"
          onClick={() => onEdit(task)}
          aria-label="Edit task"
          className="rounded-md p-1.5 text-muted-foreground hover:bg-surface-sunken hover:text-foreground"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onDelete}
          disabled={deleteMut.isPending}
          aria-label="Delete task"
          className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/20 hover:text-destructive"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
