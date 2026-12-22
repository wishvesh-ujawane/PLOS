"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field, ScoreControl } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { DraftBox, PillarNumbers } from "./ReviewParts";
import type { DraftPillar, PillarWeekStats, Review, ReviewPillar } from "./use-reviews";

export interface PillarForm {
  score: number | null;
  nowText: string;
  targetText: string;
  nextText: string;
}

export function formOf(row: ReviewPillar): PillarForm {
  return {
    score: row.score,
    nowText: row.nowText ?? "",
    targetText: row.targetText ?? "",
    nextText: row.nextText ?? "",
  };
}

const TEXT_FIELDS: Array<{ key: "nowText" | "targetText" | "nextText"; label: string }> = [
  { key: "nowText", label: "Now" },
  { key: "targetText", label: "Target" },
  { key: "nextText", label: "Next" },
];

/**
 * One pillar step (DESIGN §14.10): the AI draft (with sources) in a dashed
 * "Proposed" container, the week's numbers, the score control and the
 * Now/Target/Next fields pre-filled from last week, plus Skip.
 */
export function PillarStep({
  index,
  total,
  row,
  stats,
  draft,
  draftStatus,
  form,
  onChange,
  onSkip,
  onRetryDraft,
  retrying,
  clashNotice,
}: {
  index: number;
  total: number;
  row: ReviewPillar;
  stats: PillarWeekStats | undefined;
  draft: DraftPillar | undefined;
  draftStatus: Review["aiDraftStatus"];
  form: PillarForm;
  onChange: (form: PillarForm) => void;
  onSkip: () => void;
  onRetryDraft: () => void;
  retrying: boolean;
  /** The choice between two versions of a field, when it was also changed elsewhere. */
  clashNotice: (field: keyof PillarForm, label: string) => React.ReactNode;
}) {
  return (
    <section aria-labelledby={`pillar-step-${row.pillarId}`} className="space-y-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id={`pillar-step-${row.pillarId}`} className="text-heading font-semibold">
          {row.name}
        </h2>
        <p className="text-small text-ink-muted tabular">
          Pillar {index + 1} of {total}
        </p>
      </div>
      <DraftBox status={draftStatus} draft={draft} onRetry={onRetryDraft} retrying={retrying} />
      {stats ? <PillarNumbers stats={stats} /> : null}
      <ScoreControl
        label={`${row.name} score`}
        value={form.score}
        onChange={(score) => onChange({ ...form, score })}
      />
      {clashNotice("score", "Score")}
      {TEXT_FIELDS.map((f) => (
        <div key={f.key}>
          <Field label={f.label} optional>
            {(p) => (
              <Textarea
                {...p}
                rows={2}
                maxLength={500}
                value={form[f.key]}
                onChange={(e) => onChange({ ...form, [f.key]: e.target.value })}
              />
            )}
          </Field>
          {clashNotice(f.key, f.label)}
        </div>
      ))}
      {draft?.next && form.nextText !== draft.next ? (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => onChange({ ...form, nextText: draft.next ?? "" })}
        >
          Use the suggested next step
        </Button>
      ) : null}
      <div>
        <Button variant="ghost" onClick={onSkip}>
          Skip this pillar
        </Button>
      </div>
    </section>
  );
}
