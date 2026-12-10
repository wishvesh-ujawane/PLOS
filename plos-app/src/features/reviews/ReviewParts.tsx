"use client";

import Link from "next/link";
import { AiText } from "@/components/ui/AiText";
import { AiBadge, PillarChip } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { SkeletonText } from "@/components/ui/skeleton";
import { Money } from "@/components/ui/stat";
import type { DraftPillar, PillarWeekStats, Review, WeekMetric } from "./use-reviews";

/** Shared pieces of the review flow and the read-only view (DESIGN §14.10). */

export function MetricValue({ metric }: { metric: WeekMetric }) {
  if (metric.kind === "money") return <Money value={metric.value} />;
  if (metric.kind === "percent") return <span className="tabular">{metric.value}%</span>;
  return <span className="tabular">{metric.value}</span>;
}

/** The week's rule-based numbers for one pillar, with links to their sources. */
export function PillarNumbers({ stats }: { stats: PillarWeekStats }) {
  return (
    <div className="space-y-2">
      <ul aria-label="This week's numbers" className="flex flex-wrap gap-2 text-small">
        <li className="rounded-full bg-surface-sunken px-2.5 py-1 tabular">
          {stats.tasksDone} tasks done
        </li>
        <li
          className={
            stats.tasksSlipped > 0
              ? "rounded-full bg-attention-soft px-2.5 py-1 tabular"
              : "rounded-full bg-surface-sunken px-2.5 py-1 tabular"
          }
        >
          {stats.tasksSlipped} slipped
        </li>
        {stats.habitsDue > 0 ? (
          <li className="rounded-full bg-surface-sunken px-2.5 py-1 tabular">
            Habits {stats.habitsDone} of {stats.habitsDue}
          </li>
        ) : null}
        {stats.metrics.map((m) => (
          <li key={m.key} className="rounded-full bg-surface-sunken px-2.5 py-1">
            {m.label}: <MetricValue metric={m} />
          </li>
        ))}
      </ul>
      {stats.sources.length > 0 ? (
        <p className="text-small text-ink-muted">
          Sources:{" "}
          {stats.sources.map((s, i) => (
            <span key={s.href + s.label}>
              {i > 0 ? " · " : null}
              <Link href={s.href} className="text-accent underline underline-offset-4">
                {s.label}
              </Link>
            </span>
          ))}
        </p>
      ) : null}
    </div>
  );
}

/** The AI draft for a pillar in a dashed "Proposed" container (DESIGN §3.5). */
export function DraftBox({
  status,
  draft,
  onRetry,
  retrying = false,
}: {
  status: Review["aiDraftStatus"];
  draft: DraftPillar | undefined;
  onRetry?: () => void;
  retrying?: boolean;
}) {
  if (status === "PENDING") {
    return (
      <div className="rounded-lg border border-dashed border-line-strong bg-surface p-4">
        <p className="mb-2 text-small text-ink-muted" role="status">
          Drafting…
        </p>
        <SkeletonText lines={3} />
      </div>
    );
  }
  if (status === "FAILED" || !draft) {
    return (
      <Notice
        tone="neutral"
        action={
          onRetry ? (
            <Button variant="secondary" size="sm" onClick={onRetry} loading={retrying}>
              Try the AI draft again
            </Button>
          ) : undefined
        }
      >
        {status === "FAILED"
          ? "AI is paused. Here are your numbers; write the review in your own words."
          : "No AI draft for this pillar."}
      </Notice>
    );
  }
  return (
    <section
      aria-label="Proposed summary"
      className="space-y-2 rounded-lg border border-dashed border-line-strong bg-surface p-4"
    >
      <p className="flex items-center gap-2 text-eyebrow font-semibold uppercase text-ink-muted">
        <AiBadge static />
        Proposed
      </p>
      <AiText text={draft.summary} />
      {draft.next ? (
        <p className="text-small text-ink-muted">
          <span className="font-semibold text-ink">Suggested next: </span>
          {draft.next}
        </p>
      ) : null}
    </section>
  );
}

export function FocusChips({ review }: { review: Review }) {
  const names = new Map(review.pillars.map((p) => [p.pillarKey, p.name]));
  if (review.focusPillars.length === 0) {
    return <p className="text-body text-ink-muted">No focus pillars chosen.</p>;
  }
  return (
    <ul aria-label="Next week's focus" className="flex flex-wrap gap-2">
      {review.focusPillars.map((key) => (
        <li key={key}>
          <PillarChip pillar={key} name={names.get(key)} />
        </li>
      ))}
    </ul>
  );
}
