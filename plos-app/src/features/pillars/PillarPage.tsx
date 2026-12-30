"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Flame, Plus, UserRound } from "lucide-react";
import { StaleNotice } from "@/components/layout/RegionBoundary";
import { useToday } from "@/components/layout/use-today";
import { StatusChip } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ClashNotice } from "@/components/ui/clash-notice";
import { LineChart } from "@/components/ui/charts/charts";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { ProgressBar } from "@/components/ui/progress";
import { SkeletonRegion } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/states";
import { sameValue, useSyncedForm } from "@/components/ui/use-synced-form";
import { useUnsavedGuard } from "@/components/ui/use-unsaved-guard";
import { GoalFormDialog, type Goal } from "@/features/goals/GoalsPage";
import { ProgressDialog } from "@/features/goals/ProgressDialog";
import { HabitFormDialog } from "@/features/habits/HabitFormDialog";
import { NewTaskDialog } from "@/features/tasks/NewTaskDialog";
import { formatDay } from "@/lib/dates";
import { PILLARS, type PillarKey } from "@/lib/pillars";
import { ApiError, apiFetch, refreshAfter } from "@/lib/query";

/** Mirrors `PillarDetailDto` (src/server/pillars/detail.ts, API §7.3). */
interface Detail {
  pillar: {
    id: string;
    key: PillarKey;
    name: string;
    score: number | null;
    nowText: string | null;
    targetText: string | null;
    nextText: string | null;
    updatedAt: string;
  };
  signals: Array<{
    code: string;
    text: string;
    severity: "INFO" | "WARN" | "ALERT";
    link: string | null;
  }>;
  goals: Goal[];
  habits: Array<{
    id: string;
    title: string;
    streak: number;
    doneToday: boolean;
    dueToday: boolean;
  }>;
  openTasks: Array<{ id: string; title: string; dueDate: string | null; isOverdue: boolean }>;
  scoreHistory: Array<{ weekStart: string; score: number }>;
}

type StatusField = "nowText" | "targetText" | "nextText";
const STATUS_FIELDS: Array<{ key: StatusField; label: string }> = [
  { key: "nowText", label: "Now" },
  { key: "targetText", label: "Target" },
  { key: "nextText", label: "Next" },
];
const TONE = { INFO: "neutral", WARN: "attention", ALERT: "danger" } as const;

function Section({
  id,
  title,
  explain,
  action,
  children,
}: {
  id: string;
  title: string;
  /** One line saying what the section is for. */
  explain?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card as="section" aria-labelledby={id}>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle as="h2" id={id}>
          {title}
        </CardTitle>
        {action}
      </CardHeader>
      <CardContent className="space-y-3">
        {explain ? <p className="text-small text-ink-muted">{explain}</p> : null}
        {children}
      </CardContent>
    </Card>
  );
}

function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button variant="secondary" size="sm" onClick={onClick}>
      <Plus aria-hidden="true" />
      {label}
    </Button>
  );
}

/** Pillar detail (PRD FR-PIL-03, DESIGN §14.2). */
export function PillarPage({ pillarKey }: { pillarKey: PillarKey }) {
  const meta = PILLARS[pillarKey];
  const Icon = meta.icon;
  const query = useQuery({
    queryKey: ["pillars", "detail", pillarKey],
    queryFn: () => apiFetch<Detail>(`/api/pillars/${pillarKey}`),
  });
  const d = query.data;
  const today = useToday();
  const [adding, setAdding] = React.useState<"goal" | "task" | "habit" | null>(null);
  const [updating, setUpdating] = React.useState<Goal | null>(null);
  const closeAdd = (open: boolean) => !open && setAdding(null);

  if (!d) {
    return query.isError ? (
      <ErrorState
        message="Couldn't load this pillar. Your data is safe. Try again."
        onRetry={() => void query.refetch()}
      />
    ) : (
      <SkeletonRegion label="Loading" lines={3} />
    );
  }

  return (
    <div className="mx-auto max-w-[1100px] space-y-4">
      <Link
        href="/board"
        className="inline-flex items-center gap-1 text-small font-semibold text-accent hover:underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Board
      </Link>
      {query.isError ? <StaleNotice query={query} /> : null}
      <header
        className="flex flex-wrap items-end justify-between gap-3 border-l-[3px] pl-3"
        style={{ borderLeftColor: meta.color }}
      >
        <div>
          <h1 className="flex animate-rise items-center gap-2 text-page font-semibold desktop:text-hero">
            <Icon aria-hidden="true" className="size-6" />
            {d.pillar.name}
          </h1>
          <p className="text-body text-ink-muted">
            {d.pillar.score !== null
              ? `Score ${d.pillar.score}/10`
              : "Not rated yet. You rate pillars in the weekly review."}
          </p>
        </div>
        <Link
          href={`/profile#pillar-${pillarKey.toLowerCase()}`}
          className="inline-flex items-center gap-1 text-small font-semibold text-accent hover:underline"
        >
          <UserRound aria-hidden="true" className="size-4" />
          What PLOS knows about this
        </Link>
      </header>
      <p className="text-body">
        To move this pillar forward: set a goal, add the tasks and habits that get you there, and
        update the goal&apos;s progress as you go.
      </p>

      <div className="grid gap-4 desktop:grid-cols-2">
        <div className="space-y-4">
          <StatusCard key={d.pillar.id} detail={d} />

          <Section
            id="pillar-goals"
            title="Goals"
            action={<AddButton label="Add goal" onClick={() => setAdding("goal")} />}
          >
            {d.goals.length === 0 ? (
              <p className="text-body text-ink-muted">No goals in this pillar yet.</p>
            ) : (
              <ul aria-label="Goals" className="space-y-4">
                {d.goals.map((g) => (
                  <li key={g.id} className="space-y-1">
                    <p className="flex items-center justify-between gap-2 text-body font-semibold">
                      {g.title}
                      {g.targetDate ? (
                        <span className="text-small font-normal text-ink-muted">
                          By {formatDay(g.targetDate, { today })}
                        </span>
                      ) : null}
                    </p>
                    <ProgressBar
                      value={g.progress}
                      label={`${g.title} progress`}
                      valueText={`${g.progress}%`}
                    />
                    {g.completedAt === null ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={`Update progress for '${g.title}'`}
                        onClick={() => setUpdating(g)}
                      >
                        Update progress
                      </Button>
                    ) : (
                      <StatusChip tone="ok">Done</StatusChip>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <Link href="/goals" className="text-small font-semibold text-accent hover:underline">
              Edit or complete goals on the Goals page
            </Link>
          </Section>

          <Section
            id="pillar-tasks"
            title="Open tasks"
            action={<AddButton label="Add task" onClick={() => setAdding("task")} />}
          >
            {d.openTasks.length === 0 ? (
              <p className="text-body text-ink-muted">No open tasks.</p>
            ) : (
              <ul aria-label="Open tasks" className="space-y-1">
                {d.openTasks.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-2 text-body">
                    <span className="truncate">{t.title}</span>
                    {t.dueDate ? (
                      <span
                        className={
                          t.isOverdue
                            ? "text-small font-semibold text-attention"
                            : "text-small text-ink-muted"
                        }
                      >
                        {formatDay(t.dueDate, { today })}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>

        <div className="space-y-4">
          <Section
            id="pillar-signals"
            title="Signals"
            explain="What needs attention here: overdue tasks, goals at risk or off track, and reminders. Select one to act on it."
          >
            {d.signals.length === 0 ? (
              <p className="text-body text-ink-muted">Nothing to flag here.</p>
            ) : (
              <ul aria-label="Signals" className="flex flex-wrap gap-2">
                {d.signals.map((s, i) => (
                  <li key={`${s.code}-${i}`}>
                    {s.link ? (
                      <Link href={s.link}>
                        <StatusChip tone={TONE[s.severity]}>{s.text}</StatusChip>
                      </Link>
                    ) : (
                      <StatusChip tone={TONE[s.severity]}>{s.text}</StatusChip>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section
            id="pillar-history"
            title="Score history"
            explain={
              <>
                Your own rating of this pillar out of 10, one point for each{" "}
                <Link href="/reviews" className="text-accent underline">
                  weekly review
                </Link>{" "}
                you finish. It isn&apos;t worked out from goals or tasks.
              </>
            }
          >
            {d.scoreHistory.length === 0 ? (
              <p className="text-body text-ink-muted">
                Scores appear here once you rate this pillar in a weekly review.
              </p>
            ) : (
              <LineChart
                summary={`${d.pillar.name} score by week, latest ${d.scoreHistory.at(-1)?.score ?? ""} out of 10`}
                categories={d.scoreHistory.map((h) => formatDay(h.weekStart, { today }))}
                series={[
                  {
                    name: "Score",
                    values: d.scoreHistory.map((h) => h.score),
                    kind: "actual",
                    color: meta.color,
                  },
                ]}
              />
            )}
          </Section>

          <Section
            id="pillar-habits"
            title="Habits"
            action={<AddButton label="Add habit" onClick={() => setAdding("habit")} />}
          >
            {d.habits.length === 0 ? (
              <p className="text-body text-ink-muted">No habits in this pillar.</p>
            ) : (
              <ul className="space-y-1">
                {d.habits.map((h) => (
                  <li key={h.id} className="flex items-center justify-between gap-2 text-body">
                    <span className="truncate">{h.title}</span>
                    <span className="flex items-center gap-1 text-small text-ink-muted">
                      <Flame aria-hidden="true" className="size-4" />
                      {h.streak}-day streak{h.dueToday && !h.doneToday ? " · due today" : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      </div>

      <ProgressDialog goal={updating} onClose={() => setUpdating(null)} />
      <GoalFormDialog
        open={adding === "goal"}
        onOpenChange={closeAdd}
        defaultPillarId={d.pillar.id}
      />
      <NewTaskDialog
        open={adding === "task"}
        onOpenChange={closeAdd}
        defaults={{ pillarId: d.pillar.id }}
      />
      <HabitFormDialog
        open={adding === "habit"}
        onOpenChange={closeAdd}
        defaultPillarId={d.pillar.id}
      />
    </div>
  );
}

/** Now / Target / Next, saved when a field loses focus. A refresh never replaces
 * what's being typed, and a field also changed elsewhere waits for the owner's choice. */
function StatusCard({ detail }: { detail: Detail }) {
  const client = useQueryClient();
  const {
    form: values,
    base: saved,
    clashes,
    dirty,
    patch,
    choose,
    sending,
    committed,
  } = useSyncedForm({
    nowText: detail.pillar.nowText ?? "",
    targetText: detail.pillar.targetText ?? "",
    nextText: detail.pillar.nextText ?? "",
  });
  // The newest version seen: this card's last save, or a later refresh.
  const [lastSave, setLastSave] = React.useState("");
  const version = lastSave > detail.pillar.updatedAt ? lastSave : detail.pillar.updatedAt;
  const [status, setStatus] = React.useState<string | null>(null);
  useUnsavedGuard(dirty);

  /** `chosen`: the owner just picked "Keep mine", so the clash no longer holds it back. */
  async function save(field: StatusField, chosen = false) {
    const text = values[field];
    if (text === saved[field] || (clashes.includes(field) && !chosen)) return;
    setStatus("Saving…");
    sending({ [field]: text });
    const send = (expectedUpdatedAt: string) =>
      apiFetch<{ updatedAt: string }>(`/api/pillars/${detail.pillar.id}`, {
        method: "PATCH",
        body: { [field]: text, expectedUpdatedAt },
      });
    try {
      const updated = await send(version).catch(async (err: unknown) => {
        if (!(err instanceof ApiError && err.status === 409)) throw err;
        // Something on the pillar changed. Only a change to this same field is a clash.
        await refreshAfter(client, "pillars");
        const latest = client.getQueryData<Detail>([
          "pillars",
          "detail",
          detail.pillar.key,
        ])?.pillar;
        if (!latest || !sameValue(latest[field] ?? "", saved[field])) throw err;
        return send(latest.updatedAt);
      });
      setLastSave(updated.updatedAt);
      committed({ [field]: text });
      setStatus("Saved");
      await refreshAfter(client, "pillars");
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setStatus("Not saved: this changed somewhere else. Your text is kept.");
      } else setStatus("Couldn't save. Check your connection and try again.");
    }
  }

  return (
    <Card as="section" aria-labelledby="pillar-status">
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle as="h2" id="pillar-status">
          Where it stands
        </CardTitle>
        <span role="status" className="text-small text-ink-muted">
          {status ?? ""}
        </span>
      </CardHeader>
      <CardContent className="space-y-3">
        {STATUS_FIELDS.map((f) => (
          <div key={f.key}>
            <Field label={f.label} optional>
              {(p) => (
                <Textarea
                  {...p}
                  rows={2}
                  value={values[f.key]}
                  maxLength={500}
                  onChange={(e) => patch({ [f.key]: e.target.value })}
                  onBlur={() => void save(f.key)}
                />
              )}
            </Field>
            {clashes.includes(f.key) ? (
              <ClashNotice
                label={f.label}
                other={saved[f.key]}
                onKeepMine={() => {
                  choose(f.key, "mine");
                  void save(f.key, true);
                }}
                onUseOther={() => {
                  choose(f.key, "other");
                  setStatus(null);
                }}
              />
            ) : null}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
