"use client";

import { useState } from "react";
import { Plus, Pencil, Trash2, Flame, Archive } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  useHabits,
  useToggleHabitLog,
  useDeleteHabit,
  useUpdateHabit,
  type HabitItem,
} from "@/hooks/useHabits";
import { HabitFormDialog } from "./HabitFormDialog";

function HabitRow({ habit, onEdit }: { habit: HabitItem; onEdit: (h: HabitItem) => void }) {
  const toggleMut = useToggleHabitLog(habit.id);
  const deleteMut = useDeleteHabit();
  const updateMut = useUpdateHabit(habit.id);

  async function toggle(date: string, current: boolean) {
    try {
      await toggleMut.mutateAsync({ date, completed: !current });
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function onDelete() {
    if (!confirm(`Delete "${habit.title}" and all its logs?`)) return;
    try {
      await deleteMut.mutateAsync(habit.id);
      toast.success("Habit deleted");
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function onArchive() {
    try {
      await updateMut.mutateAsync({ archived: !habit.archivedAt });
      toast.success(habit.archivedAt ? "Habit restored" : "Habit archived");
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  return (
    <div className="group flex items-center gap-3 rounded-md border border-input bg-card/50 p-3 transition hover:border-primary/40">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">{habit.title}</span>
          {habit.isRitual && habit.ritualType && (
            <Badge variant="secondary">{habit.ritualType}</Badge>
          )}
          {habit.workModes.length > 0 &&
            habit.workModes.map((m) => (
              <Badge key={m} variant="outline">
                {m}
              </Badge>
            ))}
          {habit.streak > 0 && (
            <span className="inline-flex items-center gap-1 text-xs text-amber-400">
              <Flame className="h-3 w-3 fill-current" /> {habit.streak}
            </span>
          )}
        </div>
        {habit.description && (
          <p className="mt-0.5 text-xs text-muted-foreground">{habit.description}</p>
        )}
      </div>

      <div className="flex items-center gap-1">
        {habit.history.map((d) => {
          const isToday = d === habit.history[habit.history.length - 1];
          return (
            <button
              key={d.date}
              type="button"
              onClick={() => toggle(d.date, d.completed)}
              disabled={toggleMut.isPending}
              title={d.date}
              className={cn(
                "h-7 w-7 rounded-md border text-[10px] transition",
                d.completed
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-input bg-transparent text-muted-foreground hover:border-primary/60",
                isToday && !d.completed && "ring-1 ring-primary/40",
              )}
            >
              {new Date(d.date + "T00:00:00Z").getUTCDate()}
            </button>
          );
        })}
      </div>

      <div className="flex items-center opacity-0 transition group-hover:opacity-100">
        <button
          type="button"
          onClick={onArchive}
          className="rounded-md p-1.5 text-muted-foreground hover:bg-surface-sunken hover:text-foreground"
          aria-label={habit.archivedAt ? "Restore" : "Archive"}
        >
          <Archive className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onEdit(habit)}
          className="rounded-md p-1.5 text-muted-foreground hover:bg-surface-sunken hover:text-foreground"
          aria-label="Edit"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onDelete}
          disabled={deleteMut.isPending}
          className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/20 hover:text-destructive"
          aria-label="Delete"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

export function HabitList() {
  const { data, isLoading, error } = useHabits(7);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<HabitItem | undefined>();

  function openCreate() {
    setEditing(undefined);
    setOpen(true);
  }
  function openEdit(h: HabitItem) {
    setEditing(h);
    setOpen(true);
  }

  const rituals = data?.habits.filter((h) => h.isRitual) ?? [];
  const daily = data?.habits.filter((h) => !h.isRitual) ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Habits</h1>
        <Button size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4" /> New habit
        </Button>
      </div>

      {isLoading && (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      )}
      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          Failed to load: {(error as Error).message}
        </div>
      )}

      {data && data.habits.length === 0 && (
        <div className="rounded-md border border-dashed border-input p-8 text-center text-sm text-muted-foreground">
          No habits yet. Add your first practice.
        </div>
      )}

      {rituals.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Rituals
          </h2>
          {rituals.map((h) => (
            <HabitRow key={h.id} habit={h} onEdit={openEdit} />
          ))}
        </section>
      )}

      {daily.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Daily
          </h2>
          {daily.map((h) => (
            <HabitRow key={h.id} habit={h} onEdit={openEdit} />
          ))}
        </section>
      )}

      <HabitFormDialog open={open} onOpenChange={setOpen} habit={editing} />
    </div>
  );
}
