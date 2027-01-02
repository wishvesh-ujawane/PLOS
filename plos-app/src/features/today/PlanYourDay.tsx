"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarCheck, MoreHorizontal, Pencil, Plus } from "lucide-react";
import { StaleNotice } from "@/components/layout/RegionBoundary";
import { useToday } from "@/components/layout/use-today";
import { Button } from "@/components/ui/button";
import { isEmpty } from "@/components/ui/changed-fields";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { Field, NumberUnitInput, SegmentedControl } from "@/components/ui/field";
import { Stepper } from "@/components/ui/flow";
import { Input } from "@/components/ui/input";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { Notice } from "@/components/ui/notice";
import { SessionNotice } from "@/components/ui/session-notice";
import { SkeletonRegion } from "@/components/ui/skeleton";
import { notify } from "@/components/ui/toast";
import { useIdempotencyKeys } from "@/components/ui/use-dialog-save";
import { useUnsavedGuard } from "@/components/ui/use-unsaved-guard";
import { useCheckIn } from "@/features/health/use-health";
import { BlockDialog } from "@/features/planning/BlockDialog";
import { DayTimeline } from "@/features/planning/DayTimeline";
import { WORK_MODE_LABELS, WORK_MODE_NAMES } from "@/features/planning/kinds";
import { ReviewPanel } from "@/features/planning/ReviewPanel";
import {
  useDay,
  useNowMinutes,
  useRefreshPlanning,
  type Block,
  type Proposal,
} from "@/features/planning/use-planning";
import { TaskDetailContent } from "@/features/tasks/TaskDetailSheet";
import type { Task } from "@/features/tasks/use-tasks";
import { formatDay, formatMinutes } from "@/lib/dates";
import { DEFAULT_TASK_MINUTES, WORK_MODES, type WorkMode } from "@/lib/planning";
import { ApiError, apiFetch, queryKeys, refreshAfter } from "@/lib/query";
import { AiText } from "@/components/ui/AiText";

/** Mirrors `StartDto` (src/server/planning/start.ts, API §7.8). */
interface StartData {
  date: string;
  started: boolean;
  skipped: boolean;
  workMode: WorkMode;
  brief: {
    firstName: string | null;
    firstFixed: { title: string; startMin: number } | null;
    overdueCount: number;
    habitsDue: number;
    keyDatesToday: string[];
    nudges: Array<{ id: string; title: string; linkUrl: string | null }>;
    /** AI-written summary (Phase 10.6), shown above the facts when present. */
    summary: string | null;
  };
  oneThing: string | null;
  oneThingSuggestion: string | null;
  candidates: Task[];
}

const STEPS = ["Day type", "One Thing", "Today's tasks", "Your day"];
const PRESELECT = 5;
const chip = "rounded-full bg-surface-sunken px-2.5 py-1";
/** The block form's values while no block is being edited. */
const NO_BLOCK = {
  title: "",
  kind: "FLEX",
  startMin: 0,
  endMin: 60,
  locked: false,
  movable: true,
  notes: null,
} as const;

function greeting(minutes: number): string {
  if (minutes < 12 * 60) return "Good morning";
  if (minutes < 17 * 60) return "Good afternoon";
  return "Good evening";
}

function message(err: unknown): string {
  return err instanceof ApiError
    ? err.message
    : "Couldn't save. Check your connection and try again.";
}

/**
 * "Plan your day" (PRD FR-PLN-10, DESIGN §14.4b): the morning brief, then four steps.
 * Left open past midnight, it moves on to the new day; once planning has begun it asks.
 */
export function PlanYourDay({ date }: { date: string }) {
  const today = useToday();
  const [day, setDay] = React.useState(date);
  return <DayPlan key={day} date={day} today={today} onToday={() => setDay(today)} />;
}

function DayPlan({ date, today, onToday }: { date: string; today: string; onToday: () => void }) {
  const router = useRouter();
  const refresh = useRefreshPlanning();
  const start = useQuery({
    queryKey: queryKeys.planningStart(date),
    queryFn: () => apiFetch<StartData>(`/api/planning/days/${date}/start`),
  });
  const day = useDay(date);
  const client = useQueryClient();
  const checkIn = useCheckIn(date);
  const nowMin = useNowMinutes(date === today);

  const [step, setStep] = React.useState(0);
  const [mode, setMode] = React.useState<WorkMode | null>(null);
  const [modeNote, setModeNote] = React.useState<string | null>(null);
  const [oneThing, setOneThing] = React.useState<string | null>(null);
  const [picked, setPicked] = React.useState<Set<string> | null>(null);
  const [minutes, setMinutes] = React.useState<Record<string, string>>({});
  const [added, setAdded] = React.useState<Task[]>([]);
  const [quickAdd, setQuickAdd] = React.useState("");
  const [quickMinutes, setQuickMinutes] = React.useState("");
  const [adding, setAdding] = React.useState(false);
  const taskKey = useIdempotencyKeys();
  const [proposal, setProposal] = React.useState<Proposal | null>(null);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [switching, setSwitching] = React.useState(false);
  /** Last night's sleep as typed; null until touched. */
  const [sleep, setSleep] = React.useState<string | null>(null);
  const [editingTask, setEditingTask] = React.useState<Task | null>(null);
  const [taskDirty, setTaskDirty] = React.useState(false);
  const [editingBlock, setEditingBlock] = React.useState<Block | null>(null);
  const [deletingBlock, setDeletingBlock] = React.useState<Block | null>(null);
  /** A proposal can be applied once; "Start my day" again after a failure skips it. */
  const apply = React.useRef<{ id: string; done: boolean } | null>(null);

  const data = start.data;
  // A refresh can bring a task added here back as a candidate; it's listed once.
  const candidateIds = new Set((data?.candidates ?? []).map((t) => t.id));
  const tasks = [...(data?.candidates ?? []), ...added.filter((t) => !candidateIds.has(t.id))];
  const chosen = picked ?? new Set((data?.candidates ?? []).slice(0, PRESELECT).map((t) => t.id));
  const currentMode = mode ?? data?.workMode ?? "WFH";
  const thing = oneThing ?? data?.oneThing ?? data?.oneThingSuggestion ?? "";
  const savedSleep = checkIn.data?.sleepHours?.toString() ?? "";

  const begun =
    step > 0 || oneThing !== null || picked !== null || added.length > 0 || quickAdd.trim() !== "";
  useUnsavedGuard(
    oneThing !== null ||
      picked !== null ||
      sleep !== null ||
      quickAdd.trim() !== "" ||
      Object.keys(minutes).length > 0,
  );
  const newDay = today !== date;
  const moveOn = React.useEffectEvent(onToday);
  React.useEffect(() => {
    if (newDay && !begun) moveOn();
  }, [newDay, begun]);

  async function changeMode(next: WorkMode) {
    const previous = mode;
    setModeNote(null);
    // Shown at once: a tap that only changes after the server answers looks ignored.
    setMode(next);
    setSwitching(true);
    try {
      await apiFetch(`/api/planning/days/${date}/work-mode`, {
        method: "PUT",
        body: { workMode: next },
      });
      await refresh();
    } catch (err) {
      setMode(previous);
      setModeNote(
        err instanceof ApiError && err.status === 409
          ? "You've already changed today's plan, so its type stays as it is. You can reset the day on the Planning page."
          : message(err),
      );
    } finally {
      setSwitching(false);
    }
  }

  /** Saves last night's sleep if it was changed here. `false`: not saved, and why is shown. */
  async function saveSleep(): Promise<boolean> {
    if (sleep === null || sleep === savedSleep) return true;
    const hours = sleep.trim() === "" ? null : Number(sleep);
    if (hours !== null && !(hours >= 0 && hours <= 24)) {
      setError("Use 0 to 24 hours of sleep.");
      return false;
    }
    setError(null);
    setBusy(true);
    try {
      await apiFetch(`/api/health/check-in/${date}`, {
        method: "PUT",
        body: { sleepHours: hours },
      });
      await refreshAfter(client, "health");
      setSleep(null);
      return true;
    } catch (err) {
      setError(message(err));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function addTask() {
    const title = quickAdd.trim();
    if (!title || adding) return;
    const estimate = quickMinutes.trim() ? Number(quickMinutes) : null;
    if (estimate !== null && (!Number.isInteger(estimate) || estimate < 1 || estimate > 720)) {
      setError("Use 1 to 720 minutes.");
      return;
    }
    setError(null);
    setAdding(true);
    try {
      const body = {
        title,
        plannedFor: date,
        ...(estimate !== null ? { estimateMin: estimate } : {}),
      };
      const task = await apiFetch<Task>("/api/tasks", {
        method: "POST",
        body,
        idempotencyKey: taskKey(body),
      });
      taskKey.reset();
      setAdded((prev) => [...prev, task]);
      // F5: a new task starts unticked; keep what was already ticked.
      setPicked(new Set(chosen));
      setQuickAdd("");
      setQuickMinutes("");
    } catch (err) {
      setError(message(err));
    } finally {
      setAdding(false);
    }
  }

  /** Asks where the ticked tasks fit. Tasks unticked in an earlier answer stay unticked. */
  async function fill() {
    const list = tasks.filter((t) => chosen.has(t.id));
    const typed = (t: Task) => (minutes[t.id] ? Number(minutes[t.id]) : null);
    const unticked = new Set(
      (proposal?.changes ?? []).filter((c) => !selected.has(c.changeId)).map((c) => c.taskId),
    );
    // An estimate typed here is saved on the task too.
    await Promise.all(
      list
        .filter((t) => typed(t) !== null && typed(t) !== t.estimateMin)
        .map((t) =>
          apiFetch(`/api/tasks/${t.id}`, { method: "PATCH", body: { estimateMin: typed(t) } }),
        ),
    );
    const p = await apiFetch<Proposal>(`/api/planning/days/${date}/fill`, {
      method: "POST",
      body: { tasks: list.map((t) => ({ taskId: t.id, minutes: typed(t) ?? t.estimateMin })) },
    });
    setProposal(p);
    setSelected(new Set(p.changes.filter((c) => !unticked.has(c.taskId)).map((c) => c.changeId)));
  }

  async function placeTasks() {
    setBusy(true);
    setError(null);
    try {
      await fill();
      setStep(3);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  /** After a block changes, the tasks are placed again around the new times. */
  async function replace() {
    setBusy(true);
    setError(null);
    try {
      await refresh();
      await fill();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  async function changeBlock(id: string, init: { method: "PATCH" | "DELETE"; body?: object }) {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/planning/blocks/${id}`, init);
      await replace();
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }

  function editTask(task: Task) {
    // Keeps the ticks as they are, even if the edit reorders the list.
    setPicked(new Set(chosen));
    setTaskDirty(false);
    setEditingTask(task);
  }

  /**
   * Closes the editor. The task stays listed, as saved, while it's still open and due or
   * planned that day: a task added here isn't in the fetched list until that is read again.
   */
  async function closeTask() {
    const before = editingTask;
    setEditingTask(null);
    setTaskDirty(false);
    if (!before) return;
    let after: Task;
    try {
      after = await apiFetch<Task>(`/api/tasks/${before.id}`);
    } catch (err) {
      // Deleted elsewhere. Any other failure leaves the row as it was.
      if (err instanceof ApiError && err.status === 404) dropTask(before.id);
      return;
    }
    const thatDay =
      after.completedAt === null &&
      ((after.dueDate !== null && after.dueDate <= date) || after.plannedFor === date);
    if (!thatDay) return dropTask(after.id);
    setAdded((prev) =>
      prev.some((t) => t.id === after.id)
        ? prev.map((t) => (t.id === after.id ? after : t))
        : [...prev, after],
    );
    if (after.estimateMin !== before.estimateMin) {
      setMinutes((m) => ({ ...m, [after.id]: "" }));
    }
  }

  function dropTask(id: string) {
    setAdded((prev) => prev.filter((t) => t.id !== id));
  }

  /** The editor deleted the task. */
  function taskDeleted() {
    if (editingTask) dropTask(editingTask.id);
    setEditingTask(null);
    setTaskDirty(false);
  }

  async function completeTask(id: string) {
    setError(null);
    try {
      await apiFetch(`/api/tasks/${id}/complete`, { method: "POST" });
      await refreshAfter(client, "tasks");
      dropTask(id);
      setEditingTask(null);
      notify("Done");
    } catch (err) {
      setEditingTask(null);
      setError(message(err));
    }
  }

  /** Applies the ticked changes once, even when starting the day is retried. */
  async function applyOnce(id: string) {
    const retry = apply.current?.id === id;
    if (retry && apply.current?.done) return;
    apply.current = { id, done: false };
    try {
      await apiFetch(`/api/planning/proposals/${id}/apply`, {
        method: "POST",
        body: { changeIds: [...selected] },
      });
    } catch (err) {
      // The first try did reach the server and only its answer was lost.
      const alreadyApplied = retry && err instanceof ApiError && err.status === 409;
      if (!alreadyApplied) throw err;
    }
    apply.current = { id, done: true };
  }

  async function finish(skip: boolean) {
    if (!(await saveSleep())) return;
    setBusy(true);
    setError(null);
    try {
      if (!skip && proposal?.proposalId) await applyOnce(proposal.proposalId);
      await apiFetch(`/api/planning/days/${date}/start`, {
        method: "POST",
        body: skip ? { skip: true } : { oneThing: thing },
      });
      await refresh();
      router.push("/board");
      router.refresh();
    } catch (err) {
      setError(
        apply.current?.done
          ? `Your tasks are in your day, but it isn't started yet. ${message(err)}`
          : message(err),
      );
      setBusy(false);
    }
  }

  async function onContinue() {
    if (step === 0 && !(await saveSleep())) return;
    if (step === 2) return void placeTasks();
    if (step === 3) return void finish(false);
    setStep((s) => s + 1);
  }

  if (!data && start.isError) {
    return (
      <Shell>
        <Notice tone="danger">
          Couldn&apos;t load your day. Nothing was changed.{" "}
          <Link href="/planning" className="font-semibold underline">
            Open the planner
          </Link>
        </Notice>
      </Shell>
    );
  }
  if (!data) {
    return (
      <Shell>
        <SkeletonRegion label="Getting your day ready" lines={3} />
        <SkeletonRegion lines={4} className="pt-4" />
      </Shell>
    );
  }

  const b = data.brief;
  const containerTitle = (id: string) => day.data?.blocks.find((x) => x.id === id)?.title;
  const titleOf = new Map(tasks.map((t) => [t.id, t.title]));

  return (
    <Shell onSkip={data.started ? undefined : () => void finish(true)} skipping={busy}>
      {newDay ? (
        <Notice
          tone="attention"
          action={
            <Button variant="secondary" size="sm" onClick={onToday}>
              Plan today
            </Button>
          }
        >
          It&apos;s a new day. This plan is for {formatDay(date, { weekday: true })}.
        </Notice>
      ) : null}
      {start.isError ? <StaleNotice query={start} /> : null}
      <Card as="section" aria-labelledby="brief-heading">
        <CardContent className="space-y-3 p-4">
          <p className="text-small text-ink-muted">{formatDay(date, { weekday: true })}</p>
          <h2 id="brief-heading" className="text-subheading font-semibold">
            {greeting(nowMin ?? 9 * 60)}
            {b.firstName ? `, ${b.firstName}` : ""}. It&apos;s a {WORK_MODE_NAMES[currentMode]} day.
          </h2>
          {b.summary ? <AiText text={b.summary} className="text-ink" /> : null}
          <ul aria-label="Today at a glance" className="flex flex-wrap gap-2 text-small">
            {b.firstFixed ? (
              <li className={chip}>
                First fixed: {b.firstFixed.title} at {formatMinutes(b.firstFixed.startMin)}
              </li>
            ) : null}
            <li
              className={
                b.overdueCount > 0
                  ? "rounded-full bg-attention-soft px-2.5 py-1 font-semibold text-attention"
                  : chip
              }
            >
              {b.overdueCount} overdue {b.overdueCount === 1 ? "task" : "tasks"}
            </li>
            <li className={chip}>
              {b.habitsDue} {b.habitsDue === 1 ? "habit" : "habits"} due
            </li>
            {b.keyDatesToday.map((k) => (
              <li key={k} className="rounded-full bg-accent-soft px-2.5 py-1">
                Today: {k}
              </li>
            ))}
          </ul>
          {b.nudges.length > 0 ? (
            <ul aria-label="Worth a look" className="list-disc space-y-1 pl-5 text-small">
              {b.nudges.map((n) => (
                <li key={n.id}>
                  {n.linkUrl ? (
                    <Link href={n.linkUrl} className="text-accent hover:underline">
                      {n.title}
                    </Link>
                  ) : (
                    n.title
                  )}
                </li>
              ))}
            </ul>
          ) : null}
        </CardContent>
      </Card>

      {data.started ? (
        <Notice tone="success">
          {data.skipped ? "You skipped planning today." : "Today is already planned."} You can plan
          again below, or{" "}
          <Link href="/board" className="font-semibold underline">
            go to the Board
          </Link>
          .
        </Notice>
      ) : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}

      <Stepper
        steps={STEPS}
        current={step}
        onBack={() => setStep((s) => Math.max(0, s - 1))}
        onContinue={() => void onContinue()}
        continueLabel={step === 2 ? "Place my tasks" : step === 3 ? "Start my day" : undefined}
        continueLoading={busy || switching}
      >
        {step === 0 ? (
          <section aria-label="Day type" className="space-y-3">
            <p className="text-body">What kind of day is it? Your routine for that type is used.</p>
            <SegmentedControl
              label="Day type"
              value={currentMode}
              onChange={(m) => void changeMode(m)}
              options={WORK_MODES.map((m) => ({ value: m, label: WORK_MODE_LABELS[m] }))}
            />
            {modeNote ? <Notice tone="attention">{modeNote}</Notice> : null}
            <div className="max-w-[16rem] pt-2">
              <Field label="How long did you sleep last night?" optional>
                {(p) => (
                  <NumberUnitInput
                    {...p}
                    unit="hrs"
                    min={0}
                    max={24}
                    step="0.25"
                    value={sleep ?? savedSleep}
                    onChange={(e) => setSleep(e.target.value)}
                  />
                )}
              </Field>
            </div>
          </section>
        ) : null}

        {step === 1 ? (
          <section aria-label="One Thing" className="space-y-3">
            <p className="text-body">If you get only one thing done today, what should it be?</p>
            <Field label="One Thing">
              {(p) => (
                <Input
                  {...p}
                  value={thing}
                  maxLength={500}
                  onChange={(e) => setOneThing(e.target.value)}
                />
              )}
            </Field>
            {data.oneThingSuggestion && thing !== data.oneThingSuggestion ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setOneThing(data.oneThingSuggestion)}
              >
                Use your top task: {data.oneThingSuggestion}
              </Button>
            ) : null}
          </section>
        ) : null}

        {step === 2 && busy ? (
          // F3: placing tasks can take a moment; show it's working.
          <SkeletonRegion label="Placing your tasks" lines={4} />
        ) : step === 2 ? (
          <section aria-label="Today's tasks" className="space-y-3">
            <p className="text-body">
              Pick what to give a time today. A blank estimate takes {DEFAULT_TASK_MINUTES} minutes.
            </p>
            {tasks.length === 0 ? (
              <p className="text-body text-ink-muted">No tasks for today yet. Add one below.</p>
            ) : (
              <ul
                aria-label="Tasks for today"
                className="divide-y divide-line rounded-md border border-line"
              >
                {tasks.map((t) => (
                  <li key={t.id} className="flex items-center gap-3 p-2">
                    <input
                      type="checkbox"
                      className="size-4 accent-[var(--color-accent)]"
                      checked={chosen.has(t.id)}
                      onChange={(e) => {
                        const next = new Set(chosen);
                        if (e.target.checked) next.add(t.id);
                        else next.delete(t.id);
                        setPicked(next);
                      }}
                      aria-label={`Plan '${t.title}' today`}
                    />
                    <span className="min-w-0 flex-1 break-words text-body">
                      {t.title}
                      {t.isOverdue ? (
                        <span className="ml-2 text-small font-semibold text-attention">
                          Overdue
                        </span>
                      ) : null}
                    </span>
                    <label className="flex items-center gap-1 text-small text-ink-muted">
                      <span className="sr-only">Minutes for &apos;{t.title}&apos;</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={720}
                        placeholder={String(t.estimateMin ?? DEFAULT_TASK_MINUTES)}
                        value={minutes[t.id] ?? ""}
                        onChange={(e) => setMinutes((m) => ({ ...m, [t.id]: e.target.value }))}
                        className="h-11 w-16 rounded-sm border border-line bg-surface px-2 text-right text-subheading text-ink tablet:h-9 tablet:text-body"
                      />
                      min
                    </label>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Edit '${t.title}'`}
                      onClick={() => editTask(t)}
                    >
                      <Pencil aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void addTask();
              }}
            >
              <div className="min-w-[12rem] flex-1">
                <Field label="Add a task for today">
                  {(p) => (
                    <Input
                      {...p}
                      value={quickAdd}
                      maxLength={500}
                      onChange={(e) => setQuickAdd(e.target.value)}
                    />
                  )}
                </Field>
              </div>
              <div className="w-28">
                <Field label="Minutes" optional>
                  {(p) => (
                    <Input
                      {...p}
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={720}
                      placeholder={String(DEFAULT_TASK_MINUTES)}
                      value={quickMinutes}
                      onChange={(e) => setQuickMinutes(e.target.value)}
                    />
                  )}
                </Field>
              </div>
              <Button type="submit" variant="secondary" loading={adding}>
                <Plus aria-hidden="true" />
                Add
              </Button>
            </form>
          </section>
        ) : null}

        {step === 3 && proposal ? (
          <section aria-label="Your day" className="space-y-4">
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
              unplacedTitles={proposal.unplaced.map((id) => titleOf.get(id) ?? "A task")}
            />
            <p className="text-small text-ink-muted">
              To change a time, use a block&apos;s menu or drag it. Your tasks are then placed
              again.
            </p>
            {day.data ? (
              <DayTimeline
                blocks={day.data.blocks}
                proposals={proposal.changes.map((c) => ({
                  id: c.changeId,
                  startMin: c.startMin,
                  endMin: c.endMin,
                  title: c.title,
                  containerId: c.containerId,
                  selected: selected.has(c.changeId),
                }))}
                label="Your day with the proposed tasks"
                nowMin={nowMin}
                onMove={(b, startMin, endMin) =>
                  void changeBlock(b.id, { method: "PATCH", body: { startMin, endMin } })
                }
                renderMenu={(b) => {
                  const block = day.data?.blocks.find((x) => x.id === b.id);
                  if (!block) return null;
                  return (
                    <Menu>
                      <MenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`More for '${block.title}'`}
                        >
                          <MoreHorizontal aria-hidden="true" />
                        </Button>
                      </MenuTrigger>
                      <MenuContent>
                        <MenuItem onSelect={() => setEditingBlock(block)}>Edit…</MenuItem>
                        <MenuItem destructive onSelect={() => setDeletingBlock(block)}>
                          Delete
                        </MenuItem>
                      </MenuContent>
                    </Menu>
                  );
                }}
              />
            ) : null}
          </section>
        ) : null}
      </Stepper>

      <Dialog
        open={editingTask !== null}
        onOpenChange={(open) => !open && void closeTask()}
        title="Edit task"
        dirty={taskDirty}
      >
        {editingTask ? (
          <TaskDetailContent
            taskId={editingTask.id}
            onClose={taskDeleted}
            onComplete={(t) => void completeTask(t.id)}
            onDirtyChange={setTaskDirty}
          />
        ) : null}
      </Dialog>
      <BlockDialog
        open={editingBlock !== null}
        onOpenChange={(open) => !open && setEditingBlock(null)}
        title="Edit block"
        submitLabel="Save"
        initial={editingBlock ?? NO_BLOCK}
        refresh={replace}
        onSubmit={async (_values, changes, send) => {
          if (editingBlock && !isEmpty(changes)) {
            await apiFetch(`/api/planning/blocks/${editingBlock.id}`, {
              method: "PATCH",
              body: changes,
              signal: send.signal,
            });
          }
          notify("Saved");
        }}
      />
      <ConfirmDialog
        open={deletingBlock !== null}
        onOpenChange={(open) => !open && setDeletingBlock(null)}
        title={`Delete '${deletingBlock?.title ?? ""}'?`}
        description="It's removed from today only. Your routine stays the same."
        confirmLabel="Delete"
        onConfirm={() => {
          const b = deletingBlock;
          setDeletingBlock(null);
          if (b) void changeBlock(b.id, { method: "DELETE" });
        }}
      />
    </Shell>
  );
}

function Shell({
  children,
  onSkip,
  skipping,
}: {
  children: React.ReactNode;
  onSkip?: () => void;
  skipping?: boolean;
}) {
  return (
    <main className="min-h-dvh bg-bg">
      <div className="mx-auto max-w-[720px] space-y-4 px-4 py-6">
        <header className="flex items-center justify-between gap-3">
          <h1 className="flex animate-rise items-center gap-2 text-page font-semibold desktop:text-hero">
            <CalendarCheck aria-hidden="true" className="size-6 text-accent" />
            Plan your day
          </h1>
          {onSkip ? (
            <Button variant="ghost" onClick={onSkip} loading={skipping}>
              Skip for today
            </Button>
          ) : null}
        </header>
        <SessionNotice />
        {children}
      </div>
    </main>
  );
}
