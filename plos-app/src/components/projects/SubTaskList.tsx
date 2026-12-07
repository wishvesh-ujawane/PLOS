"use client";

import { useState } from "react";
import { Check, Trash2, Plus } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  useCreateSubtask,
  useDeleteSubtask,
  useUpdateSubtask,
  type SubTask,
} from "@/hooks/useProjects";
import { cn } from "@/lib/utils";

interface Props {
  projectId: string;
  subtasks: SubTask[];
}

export function SubTaskList({ projectId, subtasks }: Props) {
  const [title, setTitle] = useState("");
  const createMut = useCreateSubtask(projectId);
  const updateMut = useUpdateSubtask(projectId);
  const deleteMut = useDeleteSubtask(projectId);

  async function onAdd(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    try {
      await createMut.mutateAsync({ title: trimmed });
      setTitle("");
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function toggle(st: SubTask) {
    try {
      await updateMut.mutateAsync({ id: st.id, input: { completed: !st.completed } });
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function remove(id: string) {
    try {
      await deleteMut.mutateAsync(id);
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  return (
    <div className="space-y-3">
      <form onSubmit={onAdd} className="flex gap-2">
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Add a subtask…"
          className="h-8"
        />
        <Button type="submit" size="sm" disabled={createMut.isPending || !title.trim()}>
          <Plus className="h-4 w-4" />
        </Button>
      </form>

      {subtasks.length === 0 ? (
        <p className="text-xs text-muted-foreground">No subtasks yet.</p>
      ) : (
        <ul className="space-y-1">
          {subtasks.map((st) => (
            <li
              key={st.id}
              className="group flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-surface-sunken/50"
            >
              <button
                type="button"
                onClick={() => toggle(st)}
                className={cn(
                  "flex h-4 w-4 shrink-0 items-center justify-center rounded border transition",
                  st.completed
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-input hover:border-primary",
                )}
                aria-label={st.completed ? "Mark incomplete" : "Mark complete"}
              >
                {st.completed && <Check className="h-3 w-3" />}
              </button>
              <span
                className={cn(
                  "flex-1 text-sm",
                  st.completed && "text-muted-foreground line-through",
                )}
              >
                {st.title}
              </span>
              <button
                type="button"
                onClick={() => remove(st.id)}
                className="rounded p-1 text-muted-foreground opacity-0 transition group-hover:opacity-100 hover:text-red-400"
                aria-label="Delete"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
