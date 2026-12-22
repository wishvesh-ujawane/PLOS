"use client";

import * as React from "react";
import { MoreHorizontal, Plus } from "lucide-react";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { useToday } from "@/components/layout/use-today";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { ListRow, RoundCheck } from "@/components/ui/list-row";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { Notice } from "@/components/ui/notice";
import { EmptyState } from "@/components/ui/states";
import { notify } from "@/components/ui/toast";
import { addDays, formatDay, formatMinutes } from "@/lib/dates";
import { WORK_MODE_LABELS, weekdaysLabel } from "@/lib/habits";
import { ApiError, apiFetch } from "@/lib/query";
import { cn } from "@/lib/utils";
import { HabitFormDialog } from "./HabitFormDialog";
import { useHabitList, useHabitLogs, useRefreshHabits, type Habit } from "./use-habits";

const STRIP_DAYS = 7;

function streakText(h: Habit): string {
  if (h.streak === 0) return "No streak yet";
  return `${h.streak}-day streak`;
}

function daysText(h: Habit): string {
  const parts = [
    weekdaysLabel(h.daysOfWeek),
    h.workModes.map((m) => WORK_MODE_LABELS[m]).join(", "),
    h.timeMin !== null ? formatMinutes(h.timeMin) : "",
  ].filter(Boolean);
  return parts.length === 0 ? "Every day" : parts.join(" · ");
}

/** Habits and rituals (PRD FR-HAB-01, DESIGN §14.3). */
export function HabitsPage() {
  const today = useToday();
  const from = addDays(today, -(STRIP_DAYS - 1));
  const [showArchived, setShowArchived] = React.useState(false);
  const habits = useHabitList(showArchived);
  const logs = useHabitLogs(from, today);
  const refresh = useRefreshHabits();
  const [creating, setCreating] = React.useState(false);
  const [editing, setEditing] = React.useState<Habit | null>(null);
  const [deleting, setDeleting] = React.useState<Habit | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  // Instant feedback for check-offs; cleared once the server state is refetched.
  const [pending, setPending] = React.useState<Map<string, boolean>>(new Map());
  const done = new Set((logs.data ?? []).map((l) => `${l.habitId}:${l.date}`));
  const days = Array.from({ length: STRIP_DAYS }, (_, i) => addDays(from, i));

  async function run(action: () => Promise<unknown>, message?: string) {
    setError(null);
    try {
      await action();
      if (message) notify(message);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save. Try again.");
    }
  }

  async function setDone(h: Habit, day: string, on: boolean) {
    const key = `${h.id}:${day}`;
    setPending((cur) => new Map(cur).set(key, on));
    await run(() =>
      apiFetch(`/api/habits/${h.id}/logs/${day}`, {
        method: on ? "PUT" : "DELETE",
        body: on ? {} : undefined,
      }),
    );
    setPending((cur) => {
      const next = new Map(cur);
      next.delete(key);
      return next;
    });
  }

  const isDone = (h: Habit, day: string) =>
    pending.get(`${h.id}:${day}`) ?? (day === today ? h.doneToday : done.has(`${h.id}:${day}`));
  function row(h: Habit) {
    const archived = h.archivedAt !== null;
    return (
      <ListRow
        key={h.id}
        muted={archived}
        leading={
          archived ? undefined : (
            <RoundCheck
              checked={isDone(h, today)}
              label={`'${h.title}' done today`}
              onChange={(on) => void setDone(h, today, on)}
            />
          )
        }
        title={h.title}
        secondary={
          <>
            <span>{streakText(h)}</span>
            <span>{daysText(h)}</span>
            {!h.dueToday && !archived ? <span>Not planned today</span> : null}
          </>
        }
        metaBelow
        meta={
          archived ? undefined : (
            <div
              className="grid grid-cols-7 gap-1 tablet:flex"
              role="group"
              aria-label={`${h.title}, last 7 days`}
            >
              {days.map((day) => {
                const on = isDone(h, day);
                return (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={on}
                    aria-label={`${h.title}, ${formatDay(day, { weekday: true, today })}: ${on ? "done" : "not done"}`}
                    onClick={() => void setDone(h, day, !on)}
                    className={cn(
                      "grid h-11 place-items-center rounded-sm border text-eyebrow font-semibold transition-colors duration-200 tablet:size-8",
                      on
                        ? "border-accent bg-accent text-on-accent"
                        : "border-line-strong bg-surface text-ink-muted",
                      day === today && "outline-2 outline-offset-1 outline-line-strong",
                    )}
                  >
                    {formatDay(day, { weekday: true }).charAt(0)}
                  </button>
                );
              })}
            </div>
          )
        }
        actions={
          <Menu>
            <MenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`More for '${h.title}'`}>
                <MoreHorizontal aria-hidden="true" />
              </Button>
            </MenuTrigger>
            <MenuContent>
              <MenuItem onSelect={() => setEditing(h)}>Edit</MenuItem>
              <MenuItem
                onSelect={() =>
                  void run(
                    () =>
                      apiFetch(`/api/habits/${h.id}`, {
                        method: "PATCH",
                        body: { archived: !archived },
                      }),
                    archived ? `Restored '${h.title}'` : `Archived '${h.title}'`,
                  )
                }
              >
                {archived ? "Restore" : "Archive"}
              </MenuItem>
              <MenuItem destructive onSelect={() => setDeleting(h)}>
                Delete
              </MenuItem>
            </MenuContent>
          </Menu>
        }
      />
    );
  }

  return (
    <div className="mx-auto max-w-[720px] space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 animate-rise space-y-2">
          <p className="text-eyebrow font-semibold uppercase tracking-[0.14em] text-accent">Do</p>
          <h1 className="text-page font-semibold desktop:text-hero">Habits</h1>
          <p className="text-body text-ink-muted">Small things, done every day.</p>
        </div>
        <Button onClick={() => setCreating(true)}>
          <Plus aria-hidden="true" />
          New habit
        </Button>
      </div>

      {error ? <Notice tone="danger">{error}</Notice> : null}

      <QueryRegion
        query={habits}
        loadingLabel="Loading habits"
        isEmpty={(list) => list.length === 0}
        empty={
          <EmptyState
            title="No habits yet."
            description="Add a small daily habit or a morning or evening ritual."
            action={<Button onClick={() => setCreating(true)}>New habit</Button>}
          />
        }
      >
        {(list) => {
          const active = list.filter((h) => !h.archivedAt);
          const groups = [
            { label: "Morning ritual", items: active.filter((h) => h.ritualType === "MORNING") },
            { label: "Evening ritual", items: active.filter((h) => h.ritualType === "EVENING") },
            { label: "Habits", items: active.filter((h) => !h.ritualType) },
            { label: "Archived", items: list.filter((h) => h.archivedAt) },
          ].filter((g) => g.items.length > 0);
          return (
            <div className="space-y-4">
              {groups.map((g) => (
                <section key={g.label} aria-label={g.label}>
                  <h2 className="mb-1 text-eyebrow font-semibold uppercase text-ink-muted">
                    {g.label}
                  </h2>
                  <ul aria-label={g.label}>{g.items.map(row)}</ul>
                </section>
              ))}
            </div>
          );
        }}
      </QueryRegion>

      <Button variant="ghost" size="sm" onClick={() => setShowArchived((v) => !v)}>
        {showArchived ? "Hide archived" : "Show archived"}
      </Button>

      <HabitFormDialog open={creating} onOpenChange={setCreating} />
      <HabitFormDialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        habit={editing}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete '${deleting?.title ?? ""}'?`}
        description="Its whole history is deleted too. Archive it instead to keep the history."
        confirmLabel="Delete"
        loading={busy}
        onConfirm={() => {
          if (!deleting) return;
          setBusy(true);
          void run(
            () => apiFetch(`/api/habits/${deleting.id}`, { method: "DELETE" }),
            `Deleted '${deleting.title}'`,
          ).finally(() => {
            setBusy(false);
            setDeleting(null);
          });
        }}
      />
    </div>
  );
}
