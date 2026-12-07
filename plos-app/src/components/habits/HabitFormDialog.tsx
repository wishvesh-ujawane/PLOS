"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { useCreateHabit, useUpdateHabit, type HabitItem } from "@/hooks/useHabits";
import type { HabitCreateInput, WorkMode } from "@/lib/validations/habit";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  habit?: HabitItem;
}

const WORK_MODES: WorkMode[] = ["WFH", "WFO", "SATURDAY", "SUNDAY"];

interface FormState {
  title: string;
  description: string;
  workModes: WorkMode[];
  isRitual: boolean;
  ritualType: "morning" | "evening" | "";
}

const empty: FormState = {
  title: "",
  description: "",
  workModes: [],
  isRitual: false,
  ritualType: "",
};

export function HabitFormDialog({ open, onOpenChange, habit }: Props) {
  const isEdit = !!habit;
  const [form, setForm] = useState<FormState>(empty);
  const createMut = useCreateHabit();
  const updateMut = useUpdateHabit(habit?.id ?? "");

  useEffect(() => {
    if (!open) return;
    if (habit) {
      setForm({
        title: habit.title,
        description: habit.description ?? "",
        workModes: habit.workModes,
        isRitual: habit.isRitual,
        ritualType: (habit.ritualType as "morning" | "evening" | null) ?? "",
      });
    } else {
      setForm(empty);
    }
  }, [open, habit]);

  const busy = createMut.isPending || updateMut.isPending;

  function toggleMode(m: WorkMode) {
    setForm((f) => ({
      ...f,
      workModes: f.workModes.includes(m) ? f.workModes.filter((x) => x !== m) : [...f.workModes, m],
    }));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const payload: HabitCreateInput = {
      title: form.title.trim(),
      description: form.description,
      workModes: form.workModes,
      isRitual: form.isRitual,
      ritualType: form.isRitual && form.ritualType ? form.ritualType : null,
    };
    try {
      if (isEdit && habit) {
        await updateMut.mutateAsync(payload);
        toast.success("Habit updated");
      } else {
        await createMut.mutateAsync(payload);
        toast.success("Habit created");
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
      title={isEdit ? "Edit habit" : "New habit"}
      description={isEdit ? "Tweak the habit." : "Build a daily ritual or recurring practice."}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="h-title">Title</Label>
          <Input
            id="h-title"
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            placeholder="e.g. Meditate 10 min"
            required
            autoFocus
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="h-desc">Description</Label>
          <Textarea
            id="h-desc"
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            placeholder="Optional — why this matters"
          />
        </div>

        <div className="space-y-2">
          <Label>Active in modes</Label>
          <div className="flex flex-wrap gap-2">
            {WORK_MODES.map((m) => {
              const on = form.workModes.includes(m);
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => toggleMode(m)}
                  className={
                    "rounded-md border px-2.5 py-1 text-xs transition " +
                    (on
                      ? "border-primary bg-primary/15 text-foreground"
                      : "border-input text-muted-foreground hover:text-foreground")
                  }
                >
                  {m}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-muted-foreground">Empty = always active.</p>
        </div>

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.isRitual}
            onChange={(e) => setForm((f) => ({ ...f, isRitual: e.target.checked }))}
            className="h-4 w-4 rounded border-input"
          />
          <span>This is a ritual (morning/evening)</span>
        </label>

        {form.isRitual && (
          <div className="space-y-1.5">
            <Label htmlFor="h-ritual">Ritual type</Label>
            <Select
              id="h-ritual"
              value={form.ritualType}
              onChange={(e) =>
                setForm((f) => ({ ...f, ritualType: e.target.value as "morning" | "evening" | "" }))
              }
            >
              <option value="">— Pick one —</option>
              <option value="morning">Morning</option>
              <option value="evening">Evening</option>
            </Select>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy || !form.title.trim()}>
            {busy ? "Saving…" : isEdit ? "Save changes" : "Create habit"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
