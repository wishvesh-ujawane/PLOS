"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Check, Clock, MoreHorizontal, Plus, Sparkles } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card } from "@/components/ui/card";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { useToday } from "@/components/layout/use-today";
import { Button } from "@/components/ui/button";
import { isEmpty } from "@/components/ui/changed-fields";
import { ConfirmDialog } from "@/components/ui/dialog";
import { SegmentedControl } from "@/components/ui/field";
import { DayNavigator } from "@/components/ui/flow";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { notify } from "@/components/ui/toast";
import { useIdempotencyKeys } from "@/components/ui/use-dialog-save";
import type { Task } from "@/features/tasks/use-tasks";
import { formatDay, istMinutes } from "@/lib/dates";
import {
  DEFAULT_WINDOW,
  WORK_MODES,
  freeSegments,
  pickSlot,
  taskHints,
  taskMinutes,
  taskSlots,
  type PlanBlock,
  type WorkMode,
} from "@/lib/planning";
import { ApiError, apiFetch } from "@/lib/query";
import { useMediaQuery } from "@/lib/use-media-query";
import { BlockDialog, type BlockValues } from "./BlockDialog";
import { DayTimeline, type TimelineBlock } from "./DayTimeline";
import { WORK_MODE_LABELS } from "./kinds";
import { ReviewPanel } from "./ReviewPanel";
import { ScheduleDialog } from "./ScheduleDialog";
import { DayGlance, FocusBlocks } from "./PlanningSide";
import { durationLabel, rangeLabel } from "./timeline";
import {
  dayKey,
  useDay,
  useNowMinutes,
  useRefreshPlanning,
  type Block,
  type Day,
  type Proposal,
} from "./use-planning";

const toPlan = (b: Block): PlanBlock => ({
  id: b.id,
  startMin: b.startMin,
  endMin: b.endMin,
  kind: b.kind,
  movable: b.movable,
  locked: b.locked,
  done: b.done,
  taskId: b.taskId,
});

function message(err: unknown): string {
  return err instanceof ApiError
    ? err.message
    : "Couldn't save. Check your connection and try again.";
}

/** Planning (PRD §7.20, DESIGN §14.4a): the time-blocked day. */
export function PlanningPage({ initialDate }: { initialDate: string }) {
  const client = useQueryClient();
  const refresh = useRefreshPlanning();
  const wide = useMediaQuery("(min-width: 700px)");
  const today = useToday();
  const [date, setDateState] = React.useState(initialDate);
  const day = useDay(date);
  const nowMin = useNowMinutes(date === today);

  const [error, setError] = React.useState<string | null>(null);
  const [needsReset, setNeedsReset] = React.useState(false);
  const [editing, setEditing] = React.useState<Block | "new" | null>(null);
  const [deleting, setDeleting] = React.useState<Block | null>(null);
  const [resetting, setResetting] = React.useState(false);
  const [scheduling, setScheduling] = React.useState<Task | null>(null);
  const scheduleKey = useIdempotencyKeys();
  const [tasksOpen, setTasksOpen] = React.useState(false);
  const [proposal, setProposal] = React.useState<Proposal | null>(null);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [busy, setBusy] = React.useState(false);

  // At midnight a page showing today moves on to the new day, unless something is being changed.
  const [seenToday, setSeenToday] = React.useState(today);
  if (today !== seenToday) {
    setSeenToday(today);
    if (date === seenToday && !editing && !scheduling && !proposal) setDateState(today);
  }

  function setDate(next: string) {
    setDateState(next);
    setProposal(null);
    setNeedsReset(false);
    setError(null);
    window.history.replaceState(null, "", next === today ? "/planning" : `/planning?date=${next}`);
  }

  async function run(action: () => Promise<unknown>, done?: string) {
    setError(null);
    try {
      const result = await action();
      if (done) notify(done);
      await refresh();
      return result;
    } catch (err) {
      setError(message(err));
      return undefined;
    }
  }

  const patchBlock = (b: TimelineBlock, body: Record<string, unknown>, done?: string) =>
    run(() => apiFetch(`/api/planning/blocks/${b.id}`, { method: "PATCH", body }), done);

  async function changeMode(mode: WorkMode) {
    setError(null);
    setNeedsReset(false);
    try {
      const next = await apiFetch<Day>(`/api/planning/days/${date}/work-mode`, {
        method: "PUT",
        body: { workMode: mode },
      });
      client.setQueryData(dayKey(date), next);
      await refresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) setNeedsReset(true);
      else setError(message(err));
    }
  }

  async function propose(kind: "fill" | "replan") {
    setBusy(true);
    setError(null);
    try {
      const p = await apiFetch<Proposal>(`/api/planning/days/${date}/${kind}`, {
        method: "POST",
        body: kind === "replan" ? { scope: "DAY" } : {},
      });
      setProposal(p);
      setSelected(new Set(p.changes.map((c) => c.changeId)));
      if (!wide) setTasksOpen(true);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  async function decide(apply: boolean) {
    if (!proposal) return;
    const ids = apply ? [...selected] : [];
    setBusy(true);
    try {
      if (proposal.proposalId) {
        const result = await apiFetch<Day & { skipped: string[] }>(
          `/api/planning/proposals/${proposal.proposalId}/apply`,
          { method: "POST", body: { changeIds: ids } },
        );
        client.setQueryData(dayKey(date), result);
        const added = ids.length - result.skipped.length;
        const moves = proposal.changes.some((c) => c.type === "move" && ids.includes(c.changeId));
        if (apply) {
          notify(
            result.skipped.length > 0
              ? `${moves ? "Applied" : "Added"} ${added}; ${result.skipped.length} no longer fit`
              : moves
                ? `Applied ${added} ${added === 1 ? "change" : "changes"}`
                : `Added ${added} to your day`,
          );
        }
      }
      setProposal(null);
      setTasksOpen(false);
      await refresh();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  const d = day.data;
  const plan = d?.blocks.map(toPlan) ?? [];
  const containerTitle = (id: string) => d?.blocks.find((b) => b.id === id)?.title;
  const taskTitle = new Map(d?.unscheduledTasks.map((t) => [t.id, t.title]) ?? []);

  function suggestion(task: Task) {
    const minutes = taskMinutes(task.estimateMin);
    const from = date === today ? istMinutes() : 0;
    const choice = pickSlot(taskSlots(plan, from), minutes, taskHints(task.title));
    return { startMin: choice?.startMin ?? DEFAULT_WINDOW.startMin, minutes };
  }

  function renderMenu(b: TimelineBlock) {
    const block = d?.blocks.find((x) => x.id === b.id);
    if (!block) return null;
    const move = (delta: number) =>
      patchBlock(
        block,
        { startMin: block.startMin + delta, endMin: block.endMin + delta },
        delta < 0 ? "Moved earlier" : "Moved later",
      );
    return (
      <Menu>
        <MenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`More for '${block.title}'`}>
            <MoreHorizontal aria-hidden="true" />
          </Button>
        </MenuTrigger>
        <MenuContent>
          <MenuItem onSelect={() => setEditing(block)}>Edit…</MenuItem>
          <MenuItem
            onSelect={() =>
              void (block.done
                ? patchBlock(block, { done: false }, "Marked not done")
                : run(
                    () => apiFetch(`/api/planning/blocks/${block.id}/complete`, { method: "POST" }),
                    "Done",
                  ))
            }
          >
            {block.done ? "Mark not done" : "Mark done"}
          </MenuItem>
          <MenuItem disabled={block.locked || block.startMin < 15} onSelect={() => void move(-15)}>
            Move earlier 15 min
          </MenuItem>
          <MenuItem disabled={block.locked || block.endMin > 1425} onSelect={() => void move(15)}>
            Move later 15 min
          </MenuItem>
          <MenuItem disabled={block.locked} onSelect={() => setEditing(block)}>
            Change time…
          </MenuItem>
          <MenuSeparator />
          <MenuItem destructive onSelect={() => setDeleting(block)}>
            Delete
          </MenuItem>
        </MenuContent>
      </Menu>
    );
  }

  const side = proposal ? (
    <ReviewPanel
      proposal={proposal}
      selected={selected}
      onToggle={(id, on) =>
        setSelected((prev) => {
          const next = new Set(prev);
          if (on) next.add(id);
          else next.delete(id);
          return next;
        })
      }
      containerTitle={containerTitle}
      unplacedTitles={proposal.unplaced.map((id) => taskTitle.get(id) ?? "A task")}
      onApply={() => void decide(true)}
      onDiscard={() => void decide(false)}
      applying={busy}
    />
  ) : (
    <UnscheduledList
      tasks={d?.unscheduledTasks ?? []}
      onSchedule={(t) => {
        setTasksOpen(false);
        setScheduling(t);
      }}
      onFill={() => void propose("fill")}
      filling={busy}
    />
  );

  const editingBlock = editing && editing !== "new" ? editing : null;
  const newBlockStart = (() => {
    const from = date === today ? istMinutes() : 0;
    return freeSegments(plan, from)[0]?.startMin ?? DEFAULT_WINDOW.startMin;
  })();
  const blockInitial: BlockValues = editingBlock
    ? editingBlock
    : {
        title: "",
        kind: "DEEP_WORK",
        startMin: newBlockStart,
        endMin: Math.min(newBlockStart + 60, 1440),
        locked: false,
        movable: true,
        notes: null,
      };

  return (
    <div className="mx-auto max-w-[1280px] space-y-6">
      <PageHeader
        eyebrow="Daily planner"
        title="Planning"
        description="Plan your time around what matters."
        actions={
          <>
            <Button onClick={() => setEditing("new")}>
              <Plus aria-hidden="true" />
              New block
            </Button>
            <Button
              variant="secondary"
              loading={busy && !proposal}
              onClick={() => void propose("replan")}
            >
              <Sparkles aria-hidden="true" />
              Re-plan with AI
            </Button>
            <Menu>
              <MenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="More planning options">
                  <MoreHorizontal aria-hidden="true" />
                </Button>
              </MenuTrigger>
              <MenuContent>
                <MenuItem onSelect={() => setResetting(true)}>Reset day to routine</MenuItem>
              </MenuContent>
            </Menu>
          </>
        }
      />

      <Card className="flex flex-wrap items-center justify-between gap-3 p-3 tablet:p-4">
        <DayNavigator date={date} onChange={setDate} today={today} />
        {d ? (
          <div className="flex flex-wrap items-center gap-3">
            <span
              aria-hidden="true"
              className="text-eyebrow font-semibold uppercase tracking-[0.14em] text-ink-muted"
            >
              Day preset
            </span>
            <SegmentedControl
              label="Day type"
              value={d.workMode}
              onChange={(m) => void changeMode(m)}
              options={WORK_MODES.map((m) => ({ value: m, label: WORK_MODE_LABELS[m] }))}
            />
          </div>
        ) : null}
      </Card>

      {needsReset ? (
        <Notice tone="attention">
          You&apos;ve changed this day&apos;s plan, so its type can&apos;t switch on its own.{" "}
          <Button variant="secondary" size="sm" onClick={() => setResetting(true)}>
            Reset the day
          </Button>
        </Notice>
      ) : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}

      <QueryRegion query={day} loadingLabel="Loading your day">
        {(data) => (
          <div className="grid gap-6 tablet:grid-cols-3">
            <Card
              as="section"
              aria-labelledby="schedule-heading"
              className="space-y-3 p-4 tablet:col-span-2 desktop:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="schedule-heading" className="text-heading font-semibold">
                  Schedule
                </h2>
                {data.blocks.length > 0 ? (
                  <p className="flex items-center gap-1.5 text-small text-ink-muted tabular">
                    <Clock aria-hidden="true" className="size-4" />
                    {rangeLabel(
                      Math.min(...data.blocks.map((b) => b.startMin)),
                      Math.max(...data.blocks.map((b) => b.endMin)),
                    )}
                  </p>
                ) : null}
              </div>
              <div className="flex items-center justify-between tablet:hidden">
                <Button variant="secondary" size="sm" onClick={() => setTasksOpen(true)}>
                  <CalendarClock aria-hidden="true" />
                  {proposal ? "Review changes" : `Tasks (${data.unscheduledTasks.length})`}
                </Button>
              </div>
              <DayTimeline
                blocks={data.blocks}
                proposals={
                  proposal?.changes.map((c) => ({
                    id: c.changeId,
                    startMin: c.startMin,
                    endMin: c.endMin,
                    title: c.title,
                    containerId: c.containerId,
                    selected: selected.has(c.changeId),
                  })) ?? []
                }
                label={`Timeline for ${formatDay(date, { weekday: true, today })}`}
                nowMin={nowMin}
                renderMenu={renderMenu}
                onToggleDone={(b, done) =>
                  void (done
                    ? run(() =>
                        apiFetch(`/api/planning/blocks/${b.id}/complete`, { method: "POST" }),
                      )
                    : patchBlock(b, { done: false }))
                }
                onMove={(b, startMin, endMin) => void patchBlock(b, { startMin, endMin })}
              />
            </Card>
            {wide ? (
              <div className="space-y-6">
                <DayGlance blocks={data.blocks} workMode={data.workMode} nowMin={nowMin} />
                <Card
                  as="aside"
                  aria-label={proposal ? "Review changes" : "Unscheduled today"}
                  className="p-4 desktop:p-6"
                >
                  {side}
                </Card>
                <FocusBlocks blocks={data.blocks} />
              </div>
            ) : null}
          </div>
        )}
      </QueryRegion>

      {!wide ? (
        <Sheet
          open={tasksOpen}
          onOpenChange={setTasksOpen}
          title={proposal ? "Review changes" : "Unscheduled today"}
        >
          <div className="p-4">{side}</div>
        </Sheet>
      ) : null}

      <BlockDialog
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        title={editingBlock ? "Edit block" : "New block"}
        submitLabel={editingBlock ? "Save" : "Add block"}
        initial={blockInitial}
        refresh={refresh}
        onSubmit={async (values, changes, send) => {
          if (editingBlock) {
            if (!isEmpty(changes)) {
              await apiFetch(`/api/planning/blocks/${editingBlock.id}`, {
                method: "PATCH",
                body: changes,
                signal: send.signal,
              });
            }
            notify("Saved");
          } else {
            await apiFetch(`/api/planning/days/${date}/blocks`, {
              method: "POST",
              body: values,
              ...send,
            });
            notify(`Added '${values.title.trim()}'`);
          }
        }}
      />
      {scheduling ? (
        <ScheduleDialog
          open
          onOpenChange={(o) => !o && setScheduling(null)}
          taskTitle={scheduling.title}
          suggestion={suggestion(scheduling)}
          onSubmit={async (startMin, endMin) => {
            const url = `/api/planning/days/${date}/schedule-task`;
            const body = { taskId: scheduling.id, startMin, endMin };
            await apiFetch(url, { method: "POST", body, idempotencyKey: scheduleKey([url, body]) });
            scheduleKey.reset();
            notify(`Scheduled '${scheduling.title}'`);
            await refresh();
          }}
        />
      ) : null}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete '${deleting?.title ?? ""}'?`}
        description="It's removed from this day only. Your routine stays the same."
        confirmLabel="Delete"
        onConfirm={() => {
          const b = deleting;
          setDeleting(null);
          if (b)
            void run(
              () => apiFetch(`/api/planning/blocks/${b.id}`, { method: "DELETE" }),
              "Deleted",
            );
        }}
      />
      <ConfirmDialog
        open={resetting}
        onOpenChange={setResetting}
        title="Reset this day to your routine?"
        description="Every change to this day is dropped and its blocks are copied from your routine again. Tasks stay in your list."
        confirmLabel="Reset day"
        onConfirm={() => {
          setResetting(false);
          setNeedsReset(false);
          void run(
            () => apiFetch(`/api/planning/days/${date}/reset`, { method: "POST" }),
            "Day reset",
          );
        }}
      />
    </div>
  );
}

function UnscheduledList({
  tasks,
  onSchedule,
  onFill,
  filling,
}: {
  tasks: Task[];
  onSchedule: (task: Task) => void;
  onFill: () => void;
  filling: boolean;
}) {
  return (
    <section aria-labelledby="unscheduled-heading" className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 id="unscheduled-heading" className="text-heading font-semibold">
          Unscheduled today
        </h2>
        {tasks.length > 0 ? (
          <Button variant="secondary" size="sm" loading={filling} onClick={onFill}>
            Fill free time
          </Button>
        ) : null}
      </div>
      {tasks.length === 0 ? (
        <div className="flex items-center gap-3 rounded-md bg-surface-sunken p-3">
          <span
            aria-hidden="true"
            className="grid size-8 place-items-center rounded-md bg-accent-soft text-accent"
          >
            <Check className="size-4 animate-[plos-check-pop_400ms_var(--ease-spring)_both]" />
          </span>
          <div>
            <p className="text-body font-semibold">All set</p>
            <p className="text-small text-ink-muted">Every task for today has a time.</p>
          </div>
        </div>
      ) : (
        <ul
          aria-label="Unscheduled tasks"
          className="stagger divide-y divide-line rounded-md border border-line"
        >
          {tasks.map((t) => (
            <li key={t.id} className="flex items-center gap-2 p-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-body">{t.title}</p>
                <p className="text-small text-ink-muted">
                  {t.estimateMin ? durationLabel(t.estimateMin) : "No estimate"}
                  {t.isOverdue ? " · Overdue" : ""}
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onSchedule(t)}
                aria-label={`Schedule '${t.title}'`}
              >
                Schedule
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
