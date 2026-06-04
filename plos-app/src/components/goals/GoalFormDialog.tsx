"use client";

import * as React from "react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { useCreateGoal, useUpdateGoal, type GoalItem } from "@/hooks/useGoals";
import { GOAL_CATEGORIES, GOAL_CATEGORY_META } from "./categoryMeta";
import { toast } from "sonner";
import type { GoalCategory, GoalHorizon } from "@/lib/validations/goal";

type Props = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  goal?: GoalItem | null;
};

const HORIZONS: { value: GoalHorizon; label: string }[] = [
  { value: "SHORT", label: "Short term (≤3 months)" },
  { value: "MEDIUM", label: "Medium term (3–12 months)" },
  { value: "LONG", label: "Long term (1+ years)" },
];

export function GoalFormDialog({ open, onOpenChange, goal }: Props) {
  const isEdit = !!goal;
  const create = useCreateGoal();
  const update = useUpdateGoal(goal?.id ?? "");

  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [category, setCategory] = React.useState<GoalCategory>("PERSONAL");
  const [horizon, setHorizon] = React.useState<GoalHorizon>("MEDIUM");
  const [targetDate, setTargetDate] = React.useState("");
  const [progress, setProgress] = React.useState(0);
  const [milestones, setMilestones] = React.useState("");

  React.useEffect(() => {
    if (!open) return;
    setTitle(goal?.title ?? "");
    setDescription(goal?.description ?? "");
    setCategory(goal?.category ?? "PERSONAL");
    setHorizon(goal?.horizon ?? "MEDIUM");
    setTargetDate(goal?.targetDate ? goal.targetDate.slice(0, 10) : "");
    setProgress(goal?.progress ?? 0);
    setMilestones((goal?.milestones ?? []).join("\n"));
  }, [open, goal]);

  const pending = create.isPending || update.isPending;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const payload = {
      title: title.trim(),
      description,
      category,
      horizon,
      targetDate: targetDate || null,
      progress,
      milestones: milestones
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
    };
    try {
      if (isEdit) await update.mutateAsync(payload);
      else await create.mutateAsync(payload);
      toast.success(isEdit ? "Goal updated" : "Goal created");
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={isEdit ? "Edit goal" : "New goal"}>
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <Label htmlFor="g-title">Title</Label>
          <Input
            id="g-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Run a half-marathon"
            autoFocus
            required
          />
        </div>
        <div>
          <Label htmlFor="g-desc">Description</Label>
          <Textarea
            id="g-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            placeholder="Why does this matter?"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="g-cat">Category</Label>
            <Select
              id="g-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value as GoalCategory)}
            >
              {GOAL_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {GOAL_CATEGORY_META[c].label}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="g-hor">Horizon</Label>
            <Select
              id="g-hor"
              value={horizon}
              onChange={(e) => setHorizon(e.target.value as GoalHorizon)}
            >
              {HORIZONS.map((h) => (
                <option key={h.value} value={h.value}>
                  {h.label}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="g-date">Target date</Label>
            <Input
              id="g-date"
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="g-prog">Progress · {progress}%</Label>
            <Input
              id="g-prog"
              type="range"
              min={0}
              max={100}
              step={5}
              value={progress}
              onChange={(e) => setProgress(Number(e.target.value))}
            />
          </div>
        </div>
        <div>
          <Label htmlFor="g-miles">Milestones · one per line</Label>
          <Textarea
            id="g-miles"
            value={milestones}
            onChange={(e) => setMilestones(e.target.value)}
            rows={3}
            placeholder={"Run 5k\nRun 10k\nRun 15k"}
          />
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={pending || !title.trim()}>
            {pending ? "Saving…" : isEdit ? "Save" : "Create"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
