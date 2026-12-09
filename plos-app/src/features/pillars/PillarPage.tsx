"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Flame, UserRound } from "lucide-react";
import { StatusChip } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LineChart } from "@/components/ui/charts/charts";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { ProgressBar } from "@/components/ui/progress";
import { SkeletonRegion } from "@/components/ui/skeleton";
import { formatDay, todayIst } from "@/lib/dates";
import { PILLARS, type PillarKey } from "@/lib/pillars";
import { ApiError, apiFetch } from "@/lib/query";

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
  goals: Array<{ id: string; title: string; progress: number; targetDate: string | null }>;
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
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Card as="section" aria-labelledby={id}>
      <CardHeader>
        <CardTitle as="h2" id={id}>
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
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
  const today = todayIst();

  if (query.isError) {
    return <Notice tone="danger">Couldn&apos;t load this pillar. Refresh to try again.</Notice>;
  }
  if (!d) {
    return <SkeletonRegion label="Loading" lines={3} />;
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

      <div className="grid gap-4 desktop:grid-cols-2">
        <div className="space-y-4">
          <StatusCard key={d.pillar.updatedAt} detail={d} />

          <Section id="pillar-goals" title="Goals">
            {d.goals.length === 0 ? (
              <p className="text-body text-ink-muted">
                No goals in this pillar.{" "}
                <Link href="/goals" className="text-accent underline">
                  Add one
                </Link>
              </p>
            ) : (
              <ul className="space-y-3">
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
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section id="pillar-tasks" title="Open tasks">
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
          <Section id="pillar-signals" title="Signals">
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

          <Section id="pillar-history" title="Score history">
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

          <Section id="pillar-habits" title="Habits">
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
    </div>
  );
}

/** Now / Target / Next, saved when a field loses focus. */
function StatusCard({ detail }: { detail: Detail }) {
  const client = useQueryClient();
  const [values, setValues] = React.useState(() => ({
    nowText: detail.pillar.nowText ?? "",
    targetText: detail.pillar.targetText ?? "",
    nextText: detail.pillar.nextText ?? "",
  }));
  const [savedAt, setSavedAt] = React.useState(detail.pillar.updatedAt);
  const [saved, setSaved] = React.useState(values);
  const [status, setStatus] = React.useState<string | null>(null);

  async function save(field: StatusField) {
    if (values[field] === saved[field]) return;
    setStatus("Saving…");
    try {
      const updated = await apiFetch<{ updatedAt: string }>(`/api/pillars/${detail.pillar.id}`, {
        method: "PATCH",
        body: { [field]: values[field], expectedUpdatedAt: savedAt },
      });
      setSavedAt(updated.updatedAt);
      setSaved((s) => ({ ...s, [field]: values[field] }));
      setStatus("Saved");
      await client.invalidateQueries({ queryKey: ["board"] });
    } catch (err) {
      setStatus(
        err instanceof ApiError && err.status === 409
          ? "This changed somewhere else. Refresh to see the latest."
          : "Couldn't save. Check your connection and try again.",
      );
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
          <Field key={f.key} label={f.label} optional>
            {(p) => (
              <Textarea
                {...p}
                rows={2}
                value={values[f.key]}
                maxLength={500}
                onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                onBlur={() => void save(f.key)}
              />
            )}
          </Field>
        ))}
      </CardContent>
    </Card>
  );
}
