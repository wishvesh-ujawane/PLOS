"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, MoreHorizontal, Plus } from "lucide-react";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { ITEM_PARAM } from "@/components/layout/split-selection";
import { StatusChip } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ClashNotices, sayDay, wordsFor } from "@/components/ui/clash-notice";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { ListRow } from "@/components/ui/list-row";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Notice } from "@/components/ui/notice";
import { ProgressBar } from "@/components/ui/progress";
import { EmptyState } from "@/components/ui/states";
import { celebrate } from "@/components/ui/confetti";
import { notify } from "@/components/ui/toast";
import { useDialogSave } from "@/components/ui/use-dialog-save";
import { useEditForm } from "@/components/ui/use-synced-form";
import { APPROVALS_KEY } from "@/features/approvals/use-approvals";
import { useKpiOptions } from "@/features/businesses/use-businesses";
import { useHoldings } from "@/features/finance/use-finance";
import { HEALTH_METRICS, METRIC_LABELS, METRIC_UNITS, type HealthMetric } from "@/lib/health";
import { useHabitList } from "@/features/habits/use-habits";
import { usePillarOptions } from "@/features/tasks/use-tasks";
import { RelatedSheet } from "@/features/links/RelatedSheet";
import { formatDay, todayIst } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import {
  GOAL_HORIZONS,
  HORIZON_LABELS,
  STATUS_LABELS,
  type GoalHorizon,
  type GoalStatus,
} from "@/lib/goals";
import { ApiError, apiFetch, refreshAfter } from "@/lib/query";
import { GoalCriteriaDialog, type GoalCriterion } from "./GoalCriteria";
import { ProgressDialog } from "./ProgressDialog";

/** Mirrors `GoalDto` (src/server/goals/service.ts, API §7.6). */
export interface Goal {
  id: string;
  title: string;
  description: string | null;
  pillarId: string | null;
  horizon: GoalHorizon;
  targetDate: string | null;
  measure: string;
  unit: string | null;
  targetValue: number | null;
  currentValue: number | null;
  startValue: number | null;
  progress: number;
  habitId: string | null;
  plannerGoalKey: string | null;
  businessKpiId: string | null;
  healthMetric: HealthMetric | null;
  criteria: GoalCriterion[];
  completedAt: string | null;
  archivedAt: string | null;
  updatedAt: string;
  status: GoalStatus | null;
}

const GOALS_KEY = ["goals"] as const;
const STATUS_TONE: Record<GoalStatus, "ok" | "attention" | "danger"> = {
  ON_TRACK: "ok",
  AT_RISK: "attention",
  OFF_TRACK: "danger",
};

/** Goals (PRD FR-GOL-01..02, DESIGN §14.3): grouped by pillar, with progress and status. */
export function GoalsPage() {
  const client = useQueryClient();
  const pillars = usePillarOptions();
  const habits = useHabitList();
  const [showArchived, setShowArchived] = React.useState(false);
  const goals = useQuery({
    queryKey: [...GOALS_KEY, "list", { showArchived }],
    queryFn: () => apiFetch<Goal[]>(`/api/goals${showArchived ? "?includeArchived=true" : ""}`),
  });
  const [creating, setCreating] = React.useState(false);
  const [editing, setEditing] = React.useState<Goal | null>(null);
  const [updating, setUpdating] = React.useState<Goal | null>(null);
  const [deleting, setDeleting] = React.useState<Goal | null>(null);
  const [criteriaFor, setCriteriaFor] = React.useState<string | null>(null);
  const [relatedTo, setRelatedTo] = React.useState<Goal | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [planning, setPlanning] = React.useState<{ id: string; title: string } | null>(null);
  const [planned, setPlanned] = React.useState<{
    title: string;
    count: number;
    fallback: boolean;
  } | null>(null);
  const today = todayIst();
  const criteriaGoal = (goals.data ?? []).find((g) => g.id === criteriaFor) ?? null;
  const habitName = new Map((habits.data ?? []).map((h) => [h.id, h.title]));

  // `/goals?item=<id>` (a search result) brings that goal into view with the focus.
  const asked = useSearchParams().get(ITEM_PARAM);
  const [revealed, setRevealed] = React.useState<string | null>(null);
  if (asked && asked !== revealed && goals.data && !goals.data.some((g) => g.id === asked)) {
    // It may be an archived one, which the list leaves out.
    setRevealed(asked);
    setShowArchived(true);
  }
  const focusAsked = React.useCallback(
    (node: HTMLElement | null) => {
      const row = node?.closest("li");
      if (!row || !asked) return;
      // After the command palette has handed the focus back as it closes.
      const timer = window.setTimeout(() => {
        row.tabIndex = -1;
        row.focus({ preventScroll: true });
        row.scrollIntoView({ block: "center" });
      }, 50);
      return () => window.clearTimeout(timer);
    },
    [asked],
  );

  async function run(action: () => Promise<unknown>, message: string) {
    setError(null);
    try {
      await action();
      notify(message);
      await refreshAfter(client, "goals");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save. Try again.");
    }
  }

  const patch = (g: Goal, body: Record<string, unknown>, message: string) =>
    run(async () => {
      await apiFetch(`/api/goals/${g.id}`, { method: "PATCH", body });
      // A goal reached gets the big burst (DESIGN §11.2).
      if (body.completed === true) celebrate();
    }, message);

  /** R2a goal planner (FR-GOL-04): proposals wait in Approvals. */
  async function plan(g: Goal) {
    setError(null);
    setPlanned(null);
    setPlanning({ id: g.id, title: g.title });
    try {
      const result = await apiFetch<{ proposals: unknown[]; aiStatus: "OK" | "FALLBACK" }>(
        `/api/goals/${g.id}/plan`,
        { method: "POST" },
      );
      setPlanned({
        title: g.title,
        count: result.proposals.length,
        fallback: result.aiStatus === "FALLBACK",
      });
      await client.invalidateQueries({ queryKey: APPROVALS_KEY });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't plan this goal. Try again.");
    } finally {
      setPlanning(null);
    }
  }

  function measureText(g: Goal): string | null {
    if (g.measure === "HABIT_STREAK") {
      return `Streak: ${g.currentValue ?? 0} of ${g.targetValue ?? 0} days (${habitName.get(g.habitId ?? "") ?? "habit"})`;
    }
    if (g.measure === "PLANNER_GOAL") {
      return g.targetValue === null
        ? "Planner goal not in the latest planner data"
        : `Planner: ${formatMoney(g.currentValue ?? 0)} of ${formatMoney(g.targetValue)}`;
    }
    if (g.measure === "HEALTH_METRIC" && g.healthMetric) {
      const unit = METRIC_UNITS[g.healthMetric];
      return g.currentValue === null
        ? `${METRIC_LABELS[g.healthMetric]}: nothing logged yet`
        : `${METRIC_LABELS[g.healthMetric]}: ${g.currentValue} of ${g.targetValue ?? "?"} ${unit}`;
    }
    if (g.measure === "BUSINESS_KPI") {
      return g.currentValue === null
        ? "KPI: no weekly value yet"
        : `KPI: ${g.currentValue}${g.targetValue !== null ? ` of ${g.targetValue}` : ""}`;
    }
    if (g.targetValue !== null && g.startValue !== null && g.targetValue < g.startValue) {
      const unit = g.unit ? ` ${g.unit}` : "";
      return `${g.currentValue ?? g.startValue}${unit} now · from ${g.startValue} to ${g.targetValue}`;
    }
    if (g.targetValue !== null) {
      return `${g.currentValue ?? 0} of ${g.targetValue}${g.unit ? ` ${g.unit}` : ""}`;
    }
    return null;
  }

  function row(g: Goal) {
    const done = g.completedAt !== null;
    return (
      <ListRow
        key={g.id}
        muted={done || g.archivedAt !== null}
        className={g.id === asked ? "focus:outline-2 focus:outline-accent" : undefined}
        title={g.id === asked ? <span ref={focusAsked}>{g.title}</span> : g.title}
        secondary={
          <>
            <span>{HORIZON_LABELS[g.horizon]}</span>
            {g.targetDate ? <span>By {formatDay(g.targetDate, { today })}</span> : null}
            {measureText(g) ? <span>{measureText(g)}</span> : null}
            {g.criteria.length > 0 ? (
              <span>
                {g.criteria.filter((c) => c.metAt !== null).length} of {g.criteria.length} criteria
                met
              </span>
            ) : null}
          </>
        }
        meta={
          <div className="flex w-40 flex-col items-end gap-1">
            {done ? (
              <StatusChip tone="ok">Done</StatusChip>
            ) : g.status ? (
              <StatusChip tone={STATUS_TONE[g.status]}>{STATUS_LABELS[g.status]}</StatusChip>
            ) : null}
            <ProgressBar
              value={g.progress}
              label={`${g.title} progress`}
              valueText={`${g.progress}%`}
              behind={g.status === "AT_RISK" || g.status === "OFF_TRACK"}
              className="w-full"
            />
            {!done && g.archivedAt === null ? (
              <Button
                variant="secondary"
                size="sm"
                aria-label={`Update progress for '${g.title}'`}
                onClick={() => setUpdating(g)}
              >
                Update progress
              </Button>
            ) : null}
          </div>
        }
        actions={
          <Menu>
            <MenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`More for '${g.title}'`}>
                <MoreHorizontal aria-hidden="true" />
              </Button>
            </MenuTrigger>
            <MenuContent>
              <MenuItem onSelect={() => setEditing(g)}>Edit</MenuItem>
              <MenuItem onSelect={() => setCriteriaFor(g.id)}>Criteria</MenuItem>
              <MenuItem onSelect={() => setRelatedTo(g)}>Related</MenuItem>
              {!done && g.archivedAt === null ? (
                <MenuItem disabled={planning !== null} onSelect={() => void plan(g)}>
                  Plan this goal
                </MenuItem>
              ) : null}
              <MenuItem
                onSelect={() =>
                  void patch(g, { completed: !done }, done ? "Goal reopened" : "Goal completed")
                }
              >
                {done ? "Reopen" : "Mark complete"}
              </MenuItem>
              <MenuItem
                onSelect={() =>
                  void patch(
                    g,
                    { archived: g.archivedAt === null },
                    g.archivedAt ? "Goal restored" : "Goal archived",
                  )
                }
              >
                {g.archivedAt ? "Restore" : "Archive"}
              </MenuItem>
              <MenuSeparator />
              <MenuItem destructive onSelect={() => setDeleting(g)}>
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
          <h1 className="text-page font-semibold desktop:text-hero">Goals</h1>
          <p className="text-body text-ink-muted">
            Where you&apos;re heading, and whether you&apos;re on track.
          </p>
        </div>
        <Button onClick={() => setCreating(true)}>
          <Plus aria-hidden="true" />
          New goal
        </Button>
      </div>

      {error ? <Notice tone="danger">{error}</Notice> : null}
      {planning ? (
        <Notice>
          <span className="inline-flex items-center gap-2">
            <Loader2 aria-hidden="true" className="size-4 animate-spin" />
            Planning &apos;{planning.title}&apos;…
          </span>
        </Notice>
      ) : planned ? (
        <Notice
          tone={planned.count > 0 ? "success" : "neutral"}
          action={
            planned.count > 0 ? (
              <Link
                href="/approvals"
                className="font-semibold text-accent underline-offset-4 hover:underline"
              >
                Review in Approvals
              </Link>
            ) : null
          }
        >
          {planned.count > 0
            ? `${planned.count} ${planned.count === 1 ? "suggestion" : "suggestions"} for '${planned.title}' ${planned.count === 1 ? "is" : "are"} waiting for you.`
            : `Nothing new to suggest for '${planned.title}'.`}
          {planned.fallback ? " AI is paused, so this is a simple starter plan." : ""}
        </Notice>
      ) : null}

      <QueryRegion
        query={goals}
        loadingLabel="Loading goals"
        isEmpty={(list) => list.length === 0}
        empty={
          <EmptyState
            title="No goals yet."
            description="Set a goal with a target date and PLOS shows whether you're on track."
            action={<Button onClick={() => setCreating(true)}>New goal</Button>}
          />
        }
      >
        {(list) => {
          const groups = [
            ...(pillars.data ?? []).map((p) => ({
              label: p.name,
              items: list.filter((g) => g.pillarId === p.id),
            })),
            { label: "No pillar", items: list.filter((g) => g.pillarId === null) },
          ].filter((g) => g.items.length > 0);
          return (
            <div className="space-y-4">
              {groups.map((grp) => (
                <section key={grp.label} aria-label={grp.label}>
                  <h2 className="mb-1 text-eyebrow font-semibold uppercase text-ink-muted">
                    {grp.label}
                  </h2>
                  <ul aria-label={`${grp.label} goals`}>{grp.items.map(row)}</ul>
                </section>
              ))}
            </div>
          );
        }}
      </QueryRegion>

      <Button variant="ghost" size="sm" onClick={() => setShowArchived((v) => !v)}>
        {showArchived ? "Hide archived" : "Show archived"}
      </Button>

      <RelatedSheet type="goal" item={relatedTo} onClose={() => setRelatedTo(null)} />
      <ProgressDialog goal={updating} onClose={() => setUpdating(null)} />
      <GoalFormDialog open={creating} onOpenChange={setCreating} />
      <GoalFormDialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        goal={editing}
      />
      <GoalCriteriaDialog
        goal={criteriaGoal}
        onClose={() => setCriteriaFor(null)}
        onChanged={() => refreshAfter(client, "goals")}
        onMarkDone={() => {
          const g = criteriaGoal;
          setCriteriaFor(null);
          if (g) void patch(g, { completed: true }, "Goal completed");
        }}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete '${deleting?.title ?? ""}'?`}
        description="Its tasks stay, without a goal. This can't be undone."
        confirmLabel="Delete"
        onConfirm={() => {
          const g = deleting;
          setDeleting(null);
          if (g)
            void run(() => apiFetch(`/api/goals/${g.id}`, { method: "DELETE" }), "Goal deleted");
        }}
      />
    </div>
  );
}

interface GoalForm {
  title: string;
  pillarId: string;
  horizon: GoalHorizon;
  targetDate: string;
  measure: "MANUAL" | "HABIT_STREAK" | "PLANNER_GOAL" | "BUSINESS_KPI" | "HEALTH_METRIC";
  habitId: string;
  plannerGoalKey: string;
  businessKpiId: string;
  healthMetric: HealthMetric;
  unit: string;
  targetValue: string;
  currentValue: string;
  startValue: string;
  progress: string;
  description: string;
  /** New goals only: "done when" criteria, one per line (F7). */
  criteria: string;
}

function formFrom(g?: Goal | null): GoalForm {
  return {
    title: g?.title ?? "",
    pillarId: g?.pillarId ?? "",
    horizon: g?.horizon ?? "MEDIUM",
    targetDate: g?.targetDate ?? "",
    measure:
      g?.measure === "HABIT_STREAK" ||
      g?.measure === "PLANNER_GOAL" ||
      g?.measure === "BUSINESS_KPI" ||
      g?.measure === "HEALTH_METRIC"
        ? g.measure
        : "MANUAL",
    habitId: g?.habitId ?? "",
    plannerGoalKey: g?.plannerGoalKey ?? "",
    businessKpiId: g?.businessKpiId ?? "",
    healthMetric: g?.healthMetric ?? "WEIGHT_KG",
    unit: g?.unit ?? "",
    targetValue:
      g?.measure !== "PLANNER_GOAL" && g?.targetValue !== null && g?.targetValue !== undefined
        ? String(g.targetValue)
        : "",
    currentValue:
      g?.measure === "MANUAL" && g?.currentValue !== null && g?.currentValue !== undefined
        ? String(g.currentValue)
        : "",
    startValue: g?.startValue != null ? String(g.startValue) : "",
    progress: g ? String(g.progress) : "0",
    description: g?.description ?? "",
    criteria: "",
  };
}

const MEASURE_WORDS: Record<GoalForm["measure"], string> = {
  MANUAL: "My own numbers",
  HABIT_STREAK: "A habit streak",
  PLANNER_GOAL: "A Master Planner goal",
  BUSINESS_KPI: "A business KPI",
  HEALTH_METRIC: "A health metric",
};

const number = (v: string) => (v.trim() === "" ? null : Number(v));

function bodyFrom(form: GoalForm) {
  return {
    title: form.title,
    description: form.description,
    pillarId: form.pillarId || null,
    horizon: form.horizon,
    targetDate: form.targetDate || null,
    measure: form.measure,
    habitId: form.measure === "HABIT_STREAK" ? form.habitId || null : null,
    plannerGoalKey: form.measure === "PLANNER_GOAL" ? form.plannerGoalKey || null : null,
    businessKpiId: form.measure === "BUSINESS_KPI" ? form.businessKpiId || null : null,
    healthMetric: form.measure === "HEALTH_METRIC" ? form.healthMetric : null,
    unit: form.measure === "MANUAL" ? form.unit : null,
    targetValue: form.measure === "PLANNER_GOAL" ? null : number(form.targetValue),
    currentValue: form.measure === "MANUAL" ? number(form.currentValue) : null,
    startValue: form.measure === "MANUAL" ? number(form.startValue) : null,
    ...(form.measure === "MANUAL" && number(form.targetValue) === null
      ? { progress: Number(form.progress) || 0 }
      : {}),
  };
}

export function GoalFormDialog({
  open,
  onOpenChange,
  goal,
  defaultPillarId = "",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  goal?: Goal | null;
  /** The pillar a new goal starts in, e.g. when added from a pillar page. */
  defaultPillarId?: string;
}) {
  const client = useQueryClient();
  const pillars = usePillarOptions();
  const habits = useHabitList();
  const plan = useHoldings();
  const kpis = useKpiOptions(open);
  const edit = useEditForm(open, goal, (g) =>
    g ? formFrom(g) : { ...formFrom(), pillarId: defaultPillarId },
  );
  const { form, patch, dirty } = edit;
  const { fields, saving, save } = useDialogSave({
    open,
    onClose: () => onOpenChange(false),
    refresh: () => refreshAfter(client, "goals"),
  });

  function submit() {
    const name = form.title.trim();
    const criteria = form.criteria
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    void save(
      (limit, keyFor) => {
        if (!goal) {
          const body = { ...bodyFrom(form), ...(criteria.length > 0 ? { criteria } : {}) };
          return apiFetch("/api/goals", {
            method: "POST",
            body,
            idempotencyKey: keyFor(body),
            signal: limit,
          });
        }
        const url = `/api/goals/${goal.id}`;
        const load = () => apiFetch<Goal>(url);
        return edit.save({ url, toBody: bodyFrom, load, limit });
      },
      { name, message: goal ? "Saved" : `Added '${name}'` },
    );
  }

  return (
    <Dialog
      open={open}
      busy={saving}
      onOpenChange={onOpenChange}
      title={goal ? "Edit goal" : "New goal"}
      dirty={dirty}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={saving} onClick={submit}>
            {goal ? "Save" : "Add goal"}
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {fields._root ? <Notice tone="danger">{fields._root}</Notice> : null}
        <ClashNotices
          edit={edit}
          describe={wordsFor<GoalForm>({
            title: "Title",
            pillarId: ["Pillar", (id) => (id ? pillars.data?.find((p) => p.id === id)?.name : "")],
            horizon: ["Horizon", (horizon) => HORIZON_LABELS[horizon]],
            targetDate: ["Target date", sayDay],
            measure: ["Measured by", (measure) => MEASURE_WORDS[measure]],
            habitId: ["Habit", (id) => (id ? habits.data?.find((h) => h.id === id)?.title : "")],
            plannerGoalKey: [
              "Planner goal",
              (id) => (id ? plan.data?.goals.find((g) => g.id === id)?.name : ""),
            ],
            businessKpiId: ["KPI", (id) => (id ? kpis.find((k) => k.id === id)?.label : "")],
            healthMetric: ["Health metric", (metric) => METRIC_LABELS[metric]],
            unit: "Unit",
            targetValue: "Target value",
            currentValue: "Current value",
            startValue: "Starting value",
            progress: "Progress (%)",
            description: "Why it matters",
            criteria: "Done when",
          })}
        />
        <Field label="Title" error={fields.title}>
          {(p) => (
            <Input
              {...p}
              value={form.title}
              maxLength={200}
              onChange={(e) => patch({ title: e.target.value })}
            />
          )}
        </Field>
        <div className="grid gap-4 tablet:grid-cols-3">
          <Field label="Pillar" optional error={fields.pillarId}>
            {(p) => (
              <Select
                {...p}
                value={form.pillarId}
                onChange={(e) => patch({ pillarId: e.target.value })}
              >
                <option value="">No pillar</option>
                {(pillars.data ?? []).map((pillar) => (
                  <option key={pillar.id} value={pillar.id}>
                    {pillar.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Horizon" error={fields.horizon}>
            {(p) => (
              <Select
                {...p}
                value={form.horizon}
                onChange={(e) => patch({ horizon: e.target.value as GoalHorizon })}
              >
                {GOAL_HORIZONS.map((h) => (
                  <option key={h} value={h}>
                    {HORIZON_LABELS[h]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Target date" optional error={fields.targetDate}>
            {(p) => (
              <Input
                {...p}
                type="date"
                value={form.targetDate}
                onChange={(e) => patch({ targetDate: e.target.value })}
              />
            )}
          </Field>
        </div>
        <Field label="Measured by" error={fields.measure}>
          {(p) => (
            <Select
              {...p}
              value={form.measure}
              onChange={(e) => patch({ measure: e.target.value as GoalForm["measure"] })}
            >
              {Object.entries(MEASURE_WORDS).map(([measure, words]) => (
                <option key={measure} value={measure}>
                  {words}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {form.measure === "PLANNER_GOAL" ? (
          <Field
            label="Planner goal"
            hint="Saved and target amounts come from your latest planner data."
            error={fields.plannerGoalKey}
          >
            {(p) => (
              <Select
                {...p}
                value={form.plannerGoalKey}
                onChange={(e) => patch({ plannerGoalKey: e.target.value })}
              >
                <option value="">
                  {plan.data?.goals.length ? "Pick a planner goal" : "Sync the planner first"}
                </option>
                {(plan.data?.goals ?? []).map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        ) : form.measure === "HEALTH_METRIC" ? (
          <div className="grid gap-4 tablet:grid-cols-2">
            <Field
              label="Health metric"
              hint="Weight uses your latest check-in; the others their 7-day average."
              error={fields.healthMetric}
            >
              {(p) => (
                <Select
                  {...p}
                  value={form.healthMetric}
                  onChange={(e) => patch({ healthMetric: e.target.value as HealthMetric })}
                >
                  {HEALTH_METRICS.map((m) => (
                    <option key={m} value={m}>
                      {METRIC_LABELS[m]} ({METRIC_UNITS[m]})
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Value to reach" error={fields.targetValue}>
              {(p) => (
                <Input
                  {...p}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  value={form.targetValue}
                  onChange={(e) => patch({ targetValue: e.target.value })}
                />
              )}
            </Field>
          </div>
        ) : form.measure === "BUSINESS_KPI" ? (
          <div className="grid gap-4 tablet:grid-cols-2">
            <Field
              label="KPI"
              hint="Progress uses the KPI's latest weekly value."
              error={fields.businessKpiId}
            >
              {(p) => (
                <Select
                  {...p}
                  value={form.businessKpiId}
                  onChange={(e) => patch({ businessKpiId: e.target.value })}
                >
                  <option value="">
                    {kpis.length ? "Pick a KPI" : "Add a KPI to a business first"}
                  </option>
                  {kpis.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field
              label="Value to reach"
              optional
              hint="Leave empty to use the KPI's own target."
              error={fields.targetValue}
            >
              {(p) => (
                <Input
                  {...p}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  value={form.targetValue}
                  onChange={(e) => patch({ targetValue: e.target.value })}
                />
              )}
            </Field>
          </div>
        ) : form.measure === "HABIT_STREAK" ? (
          <div className="grid gap-4 tablet:grid-cols-2">
            <Field label="Habit" error={fields.habitId}>
              {(p) => (
                <Select
                  {...p}
                  value={form.habitId}
                  onChange={(e) => patch({ habitId: e.target.value })}
                >
                  <option value="">Pick a habit</option>
                  {(habits.data ?? []).map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.title}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Streak to reach (days)" error={fields.targetValue}>
              {(p) => (
                <Input
                  {...p}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={form.targetValue}
                  onChange={(e) => patch({ targetValue: e.target.value })}
                />
              )}
            </Field>
          </div>
        ) : (
          <div className="grid gap-4 tablet:grid-cols-2">
            <Field
              label="Target value"
              optional
              hint="Leave empty to set progress by hand."
              error={fields.targetValue}
            >
              {(p) => (
                <Input
                  {...p}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  value={form.targetValue}
                  onChange={(e) => patch({ targetValue: e.target.value })}
                />
              )}
            </Field>
            <Field
              label="Starting value"
              optional
              hint="For a number going down, like weight."
              error={fields.startValue}
            >
              {(p) => (
                <Input
                  {...p}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  value={form.startValue}
                  onChange={(e) => patch({ startValue: e.target.value })}
                />
              )}
            </Field>
            <Field label="Current value" optional error={fields.currentValue}>
              {(p) => (
                <Input
                  {...p}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  value={form.currentValue}
                  onChange={(e) => patch({ currentValue: e.target.value })}
                />
              )}
            </Field>
            {form.targetValue.trim() === "" ? (
              <Field label="Progress (%)" error={fields.progress}>
                {(p) => (
                  <Input
                    {...p}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={100}
                    value={form.progress}
                    onChange={(e) => patch({ progress: e.target.value })}
                  />
                )}
              </Field>
            ) : (
              <Field label="Unit" optional error={fields.unit}>
                {(p) => (
                  <Input
                    {...p}
                    value={form.unit}
                    maxLength={40}
                    onChange={(e) => patch({ unit: e.target.value })}
                  />
                )}
              </Field>
            )}
          </div>
        )}
        <Field label="Why it matters" optional error={fields.description}>
          {(p) => (
            <Textarea
              {...p}
              value={form.description}
              onChange={(e) => patch({ description: e.target.value })}
            />
          )}
        </Field>
        {goal ? null : (
          <Field
            label="Done when"
            optional
            hint="One per line. Tick each one as it becomes true."
            error={Object.entries(fields).find(([k]) => k.startsWith("criteria"))?.[1]}
          >
            {(p) => (
              <Textarea
                {...p}
                rows={3}
                value={form.criteria}
                onChange={(e) => patch({ criteria: e.target.value })}
              />
            )}
          </Field>
        )}
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Dialog>
  );
}
