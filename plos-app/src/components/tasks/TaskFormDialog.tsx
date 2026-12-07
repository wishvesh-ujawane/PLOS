"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { useCreateTask, useUpdateTask, type TaskListItem } from "@/hooks/useTasks";
import { useProjects } from "@/hooks/useProjects";
import type { TaskCreateInput, Priority } from "@/lib/validations/task";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  task?: TaskListItem;
  defaultProjectId?: string;
  defaultTodayFlag?: boolean;
}

interface FormState {
  title: string;
  notes: string;
  priority: Priority;
  dueDate: string; // yyyy-mm-dd
  todayFlag: boolean;
  projectId: string;
}

const emptyForm: FormState = {
  title: "",
  notes: "",
  priority: "P3",
  dueDate: "",
  todayFlag: false,
  projectId: "",
};

function toDateInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function TaskFormDialog({
  open,
  onOpenChange,
  task,
  defaultProjectId,
  defaultTodayFlag,
}: Props) {
  const isEdit = !!task;
  const [form, setForm] = useState<FormState>(emptyForm);
  const createMut = useCreateTask();
  const updateMut = useUpdateTask(task?.id ?? "");
  const { data: projects } = useProjects({ status: "ACTIVE" });

  useEffect(() => {
    if (!open) return;
    if (task) {
      setForm({
        title: task.title,
        notes: task.notes ?? "",
        priority: task.priority,
        dueDate: toDateInput(task.dueDate),
        todayFlag: task.todayFlag,
        projectId: task.projectId ?? "",
      });
    } else {
      setForm({
        ...emptyForm,
        projectId: defaultProjectId ?? "",
        todayFlag: defaultTodayFlag ?? false,
      });
    }
  }, [open, task, defaultProjectId, defaultTodayFlag]);

  const busy = createMut.isPending || updateMut.isPending;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const payload: TaskCreateInput = {
      title: form.title.trim(),
      notes: form.notes,
      priority: form.priority,
      dueDate: form.dueDate ? new Date(form.dueDate).toISOString() : null,
      todayFlag: form.todayFlag,
      completed: task?.completed ?? false,
      projectId: form.projectId || null,
    };
    try {
      if (isEdit && task) {
        await updateMut.mutateAsync(payload);
        toast.success("Task updated");
      } else {
        await createMut.mutateAsync(payload);
        toast.success("Task created");
      }
      onOpenChange(false);
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={isEdit ? "Edit task" : "New task"}
      description={isEdit ? "Update task details." : "Capture a new action item."}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="t-title">Title</Label>
          <Input
            id="t-title"
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            placeholder="What needs doing?"
            required
            autoFocus
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="t-priority">Priority</Label>
            <Select
              id="t-priority"
              value={form.priority}
              onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value as Priority }))}
            >
              <option value="P1">P1 — Urgent</option>
              <option value="P2">P2 — High</option>
              <option value="P3">P3 — Normal</option>
              <option value="P4">P4 — Low</option>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="t-due">Due date</Label>
            <Input
              id="t-due"
              type="date"
              value={form.dueDate}
              onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="t-project">Project</Label>
          <Select
            id="t-project"
            value={form.projectId}
            onChange={(e) => setForm((f) => ({ ...f, projectId: e.target.value }))}
          >
            <option value="">— No project (Inbox) —</option>
            {projects?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.emoji ? `${p.emoji} ` : ""}
                {p.title}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="t-notes">Notes</Label>
          <Textarea
            id="t-notes"
            value={form.notes}
            onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
            placeholder="Optional context, links, ideas…"
          />
        </div>

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.todayFlag}
            onChange={(e) => setForm((f) => ({ ...f, todayFlag: e.target.checked }))}
            className="h-4 w-4 rounded border-input"
          />
          <span>Add to Today</span>
        </label>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy || !form.title.trim()}>
            {busy ? "Saving…" : isEdit ? "Save changes" : "Create task"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
