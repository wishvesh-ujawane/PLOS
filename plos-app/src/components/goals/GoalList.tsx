"use client";

import * as React from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/layout/PageHeader";
import { Skeleton } from "@/components/ui/skeleton";
import { GoalFormDialog } from "./GoalFormDialog";
import { GOAL_CATEGORIES, GOAL_CATEGORY_META } from "./categoryMeta";
import {
  useGoals,
  useDeleteGoal,
  useUpdateGoal,
  type GoalCategory,
  type GoalItem,
} from "@/hooks/useGoals";
import { Plus, Target, Check, Pencil, Trash2, Calendar } from "lucide-react";
import { cn, formatDate } from "@/lib/utils";
import { toast } from "sonner";

export function GoalList() {
  const [filter, setFilter] = React.useState<GoalCategory | "ALL">("ALL");
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<GoalItem | null>(null);
  const { data: goals, isLoading, error } = useGoals({ category: filter });

  const active = (goals ?? []).filter((g) => !g.completedAt);
  const done = (goals ?? []).filter((g) => g.completedAt);

  function openCreate() {
    setEditing(null);
    setDialogOpen(true);
  }
  function openEdit(g: GoalItem) {
    setEditing(g);
    setDialogOpen(true);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Goals"
        subtitle={
          goals
            ? `${active.length} active · ${done.length} completed`
            : "Define what you're aiming for"
        }
        action={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            New goal
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant={filter === "ALL" ? "secondary" : "ghost"}
          size="sm"
          onClick={() => setFilter("ALL")}
        >
          All
        </Button>
        {GOAL_CATEGORIES.map((c) => {
          const meta = GOAL_CATEGORY_META[c];
          return (
            <Button
              key={c}
              variant={filter === c ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setFilter(c)}
              className="gap-1.5"
            >
              <span className={cn("h-1.5 w-1.5 rounded-full", meta.dot)} />
              {meta.label}
            </Button>
          );
        })}
      </div>

      {error ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {(error as Error).message}
        </div>
      ) : null}

      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-44 w-full" />
          ))}
        </div>
      ) : active.length === 0 && done.length === 0 ? (
        <EmptyState onCreate={openCreate} />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {active.map((g) => (
              <GoalCard key={g.id} goal={g} onEdit={() => openEdit(g)} />
            ))}
          </div>

          {done.length > 0 && (
            <div className="space-y-2 pt-4">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Completed
              </p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {done.map((g) => (
                  <GoalCard key={g.id} goal={g} onEdit={() => openEdit(g)} />
                ))}
              </div>
            </div>
          )}
        </>
      )}

      <GoalFormDialog open={dialogOpen} onOpenChange={setDialogOpen} goal={editing} />
    </div>
  );
}

function EmptyState({ onCreate }: { onCreate: () => void }) {
  return (
    <Card className="flex flex-col items-center gap-3 py-12 text-center">
      <div className="grid h-12 w-12 place-items-center rounded-full bg-accent text-accent-foreground">
        <Target className="h-5 w-5" />
      </div>
      <div>
        <p className="font-medium">No goals yet</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Start with one outcome that would change the next 6 months.
        </p>
      </div>
      <Button onClick={onCreate}>
        <Plus className="h-4 w-4" />
        Add your first goal
      </Button>
    </Card>
  );
}

function GoalCard({ goal, onEdit }: { goal: GoalItem; onEdit: () => void }) {
  const meta = GOAL_CATEGORY_META[goal.category];
  const del = useDeleteGoal();
  const upd = useUpdateGoal(goal.id);
  const isDone = !!goal.completedAt;

  const daysLeft = goal.targetDate
    ? Math.ceil((new Date(goal.targetDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    : null;

  async function toggleDone() {
    try {
      await upd.mutateAsync({ completed: !isDone });
      toast.success(isDone ? "Reopened" : "Goal completed!");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    }
  }
  async function onDelete() {
    if (!confirm(`Delete "${goal.title}"?`)) return;
    try {
      await del.mutateAsync(goal.id);
      toast.success("Goal deleted");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    }
  }
  async function quickBump(delta: number) {
    const next = Math.max(0, Math.min(100, goal.progress + delta));
    try {
      await upd.mutateAsync({ progress: next });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    }
  }

  return (
    <Card
      className={cn(
        "group relative flex flex-col gap-3 p-4 transition-colors hover:border-foreground/20",
        isDone && "opacity-70",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <Badge className={cn(meta.bg, meta.text, "border-0")}>{meta.label}</Badge>
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
            {goal.horizon === "SHORT" ? "Short" : goal.horizon === "MEDIUM" ? "Medium" : "Long"}
          </span>
        </div>
        <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7"
            onClick={toggleDone}
            title={isDone ? "Reopen" : "Mark complete"}
          >
            <Check className="h-3.5 w-3.5" />
          </Button>
          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={onEdit}>
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7 text-muted-foreground hover:text-destructive"
            onClick={onDelete}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <div>
        <h3 className={cn("font-medium leading-tight", isDone && "line-through")}>{goal.title}</h3>
        {goal.description ? (
          <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{goal.description}</p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Progress</span>
          <span className="font-medium text-foreground">{goal.progress}%</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className={cn("h-full rounded-full transition-all", meta.dot)}
            style={{ width: `${goal.progress}%` }}
          />
        </div>
        <div className="flex items-center justify-between pt-0.5">
          <div className="flex gap-1">
            <Button
              size="sm"
              variant="outline"
              className="h-6 px-2 text-xs"
              onClick={() => quickBump(-10)}
              disabled={goal.progress === 0}
            >
              −10
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-6 px-2 text-xs"
              onClick={() => quickBump(10)}
              disabled={goal.progress === 100}
            >
              +10
            </Button>
          </div>
          {goal.milestones.length > 0 ? (
            <span className="text-[11px] text-muted-foreground">
              {goal.milestones.length} milestones
            </span>
          ) : null}
        </div>
      </div>

      <div className="mt-auto flex items-center justify-between text-xs text-muted-foreground">
        {goal.targetDate ? (
          <span className="inline-flex items-center gap-1">
            <Calendar className="h-3 w-3" />
            {formatDate(goal.targetDate)}
            {daysLeft !== null ? (
              <span className={cn(daysLeft < 0 && "text-destructive")}>
                · {daysLeft < 0 ? `${Math.abs(daysLeft)}d overdue` : `${daysLeft}d left`}
              </span>
            ) : null}
          </span>
        ) : (
          <span />
        )}
        {isDone ? <span className="text-emerald-400">Completed</span> : null}
      </div>
    </Card>
  );
}
