"use client";

import { useState } from "react";
import { Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { TaskRow } from "./TaskRow";
import { TaskFormDialog } from "./TaskFormDialog";
import { useTasks, type TaskListItem } from "@/hooks/useTasks";
import type { Priority, TaskView } from "@/lib/validations/task";

const VIEW_TABS: Array<{ id: TaskView; label: string }> = [
  { id: "TODAY", label: "Today" },
  { id: "WEEK", label: "Week" },
  { id: "OVERDUE", label: "Overdue" },
  { id: "INBOX", label: "Inbox" },
  { id: "ALL", label: "All" },
  { id: "COMPLETED", label: "Done" },
];

export function TaskList() {
  const [view, setView] = useState<TaskView>("TODAY");
  const [priority, setPriority] = useState<Priority | "ALL">("ALL");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<TaskListItem | undefined>(undefined);

  const { data: tasks, isLoading, error } = useTasks({ view, priority, q: q || undefined });

  function openCreate() {
    setEditing(undefined);
    setOpen(true);
  }
  function openEdit(t: TaskListItem) {
    setEditing(t);
    setOpen(true);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Tasks</h1>
        <Button size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4" /> New task
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-1 border-b border-input">
        {VIEW_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setView(tab.id)}
            className={
              "rounded-t-md border-b-2 px-3 py-1.5 text-sm transition " +
              (view === tab.id
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground")
            }
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search tasks…"
            className="pl-8"
          />
        </div>
        <Select
          value={priority}
          onChange={(e) => setPriority(e.target.value as Priority | "ALL")}
          className="w-auto"
        >
          <option value="ALL">All priorities</option>
          <option value="P1">P1 only</option>
          <option value="P2">P2 only</option>
          <option value="P3">P3 only</option>
          <option value="P4">P4 only</option>
        </Select>
      </div>

      {isLoading && (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      )}
      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          Failed to load tasks: {(error as Error).message}
        </div>
      )}

      {!isLoading && tasks && tasks.length === 0 && (
        <div className="rounded-md border border-dashed border-input p-8 text-center text-sm text-muted-foreground">
          Nothing here. Hit <span className="text-foreground">New task</span> to capture your first
          action.
        </div>
      )}

      {tasks && tasks.length > 0 && (
        <div className="divide-y divide-border/30 rounded-md border border-input">
          {tasks.map((t) => (
            <TaskRow key={t.id} task={t} onEdit={openEdit} />
          ))}
        </div>
      )}

      <TaskFormDialog open={open} onOpenChange={setOpen} task={editing} />
    </div>
  );
}
