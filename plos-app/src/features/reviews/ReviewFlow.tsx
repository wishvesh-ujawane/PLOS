"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { ApprovalCard } from "@/components/ui/approval-card";
import { StatusChip } from "@/components/ui/badge";
import { changedFields, isEmpty } from "@/components/ui/changed-fields";
import { CHOOSE_FIRST, ClashNotice } from "@/components/ui/clash-notice";
import { Stepper } from "@/components/ui/flow";
import { Notice } from "@/components/ui/notice";
import { Stat } from "@/components/ui/stat";
import { notify } from "@/components/ui/toast";
import { sameValue, useSyncedForm } from "@/components/ui/use-synced-form";
import { useUnsavedGuard } from "@/components/ui/use-unsaved-guard";
import { decisionUrl, eyebrowFor, useRefreshApprovals } from "@/features/approvals/use-approvals";
import { formatRelativeDay, todayIst } from "@/lib/dates";
import type { PillarKey } from "@/lib/pillars";
import { MAX_FOCUS_PILLARS } from "@/lib/reviews";
import { ApiError, apiFetch } from "@/lib/query";
import { FocusChips } from "./ReviewParts";
import { PillarStep, formOf, type PillarForm } from "./PillarStep";
import { REVIEWS_KEY, useRefreshReviews, type Review } from "./use-reviews";

/** Every pillar's answers as one form, a key per field, so each field is kept on its own. */
type Answers = Record<string, string | number | null>;
const FIELDS = ["score", "nowText", "targetText", "nextText"] as const;
const keyOf = (pillarId: string, field: keyof PillarForm) => `${pillarId}:${field}`;
const toAnswers = (pillarId: string, form: Partial<PillarForm>): Answers =>
  Object.fromEntries(
    Object.entries(form).map(([field, value]) => [
      keyOf(pillarId, field as keyof PillarForm),
      value,
    ]),
  );
const answersOf = (answers: Answers, pillarId: string) =>
  Object.fromEntries(FIELDS.map((f) => [f, answers[keyOf(pillarId, f)]])) as unknown as PillarForm;

const DECIDED: Record<string, string> = {
  APPROVED: "Added",
  REJECTED: "Rejected",
  EXPIRED: "Expired",
  FAILED: "Couldn't add",
};

function message(err: unknown): string {
  return err instanceof ApiError
    ? err.message
    : "Couldn't save. Check your connection and try again.";
}

/**
 * The weekly review stepper (DESIGN §14.10): overview → one step per pillar →
 * next week's focus → proposed tasks → summary. Each pillar is saved when you
 * continue, so leaving midway keeps your answers.
 */
export function ReviewFlow({
  review,
  onDirtyChange,
}: {
  review: Review;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const router = useRouter();
  const client = useQueryClient();
  const refreshReviews = useRefreshReviews();
  const refreshApprovals = useRefreshApprovals();
  const pillars = review.pillars;
  const steps = [
    "Overview",
    ...pillars.map((p) => p.name),
    "Next week's focus",
    "Proposed tasks",
    "Summary",
  ];
  const focusStep = pillars.length + 1;
  const tasksStep = focusStep + 1;
  const summaryStep = tasksStep + 1;

  const [step, setStep] = React.useState(0);
  const answers = useSyncedForm<Answers>(
    Object.assign({}, ...pillars.map((p) => toAnswers(p.pillarId, formOf(p)))),
  );
  const clashing = (pillarId: string) =>
    FIELDS.some((f) => answers.clashes.includes(keyOf(pillarId, f)));
  const nextFocus = useSyncedForm<{ keys: PillarKey[] }>({ keys: review.focusPillars });
  const focus = nextFocus.form.keys;
  const dirty = answers.dirty || nextFocus.dirty;
  useUnsavedGuard(dirty);
  React.useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);
  const [busy, setBusy] = React.useState(false);
  const [retrying, setRetrying] = React.useState(false);
  const [deciding, setDeciding] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const refresh = () => client.invalidateQueries({ queryKey: REVIEWS_KEY });
  const statsOf = new Map(review.weekStats.pillars.map((s) => [s.pillarId, s]));
  const draftOf = new Map((review.aiDraft?.pillars ?? []).map((d) => [d.pillarKey, d]));
  const o = review.weekStats.overall;

  /** Saves the changed answers of one pillar, unless another device changed the same ones. */
  async function savePillar(index: number) {
    const row = pillars[index]!;
    const base = answersOf(answers.base, row.pillarId);
    const changes = changedFields(answersOf(answers.form, row.pillarId), base);
    const draftSummary = draftOf.get(row.pillarKey)?.summary ?? null;
    const body = {
      ...changes,
      // The AI summary the owner reviewed becomes part of the review's history.
      ...(draftSummary && !row.summary ? { summary: draftSummary } : {}),
    };
    if (isEmpty(body)) return;
    answers.sending(toAnswers(row.pillarId, changes));
    const send = (expectedUpdatedAt: string) =>
      apiFetch(`/api/reviews/${review.id}/pillars/${row.pillarId}`, {
        method: "PUT",
        body: { ...body, expectedUpdatedAt },
      });
    await send(row.updatedAt).catch(async (err: unknown) => {
      if (!(err instanceof ApiError && err.status === 409)) throw err;
      await refresh();
      const latest = client
        .getQueryData<Review>([...REVIEWS_KEY, "detail", review.id])
        ?.pillars.find((p) => p.pillarId === row.pillarId);
      const now = latest ? formOf(latest) : null;
      const untouched =
        now &&
        (Object.keys(changes) as Array<keyof PillarForm>).every((f) => sameValue(now[f], base[f]));
      if (!latest || !untouched) throw err;
      await send(latest.updatedAt);
    });
    answers.committed(toAnswers(row.pillarId, changes));
  }

  async function onContinue() {
    const undecided =
      step === focusStep
        ? nextFocus.clashes.length > 0
        : step >= 1 && step <= pillars.length && clashing(pillars[step - 1]!.pillarId);
    if (undecided) return setError(CHOOSE_FIRST);
    setError(null);
    setBusy(true);
    try {
      if (step >= 1 && step <= pillars.length) await savePillar(step - 1);
      if (step === focusStep) {
        nextFocus.sending({ keys: focus });
        await apiFetch(`/api/reviews/${review.id}`, {
          method: "PATCH",
          body: { focusPillars: focus },
        });
        nextFocus.committed({ keys: focus });
      }
      if (step === summaryStep) {
        await apiFetch(`/api/reviews/${review.id}/finalise`, { method: "POST" });
        await refreshReviews();
        notify("Review saved. Your pillars are updated.");
        router.push("/reviews");
        return;
      }
      await refresh();
      setStep((s) => s + 1);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  async function retryDraft() {
    setRetrying(true);
    try {
      await apiFetch(`/api/reviews/${review.id}/draft`, { method: "POST" });
      await refresh();
    } catch (err) {
      setError(message(err));
    } finally {
      setRetrying(false);
    }
  }

  async function decide(id: string, decision: "approve" | "reject") {
    const proposal = review.proposals.find((p) => p.id === id);
    if (!proposal) return;
    setDeciding(id);
    setError(null);
    try {
      await apiFetch(decisionUrl(proposal, decision), {
        method: "POST",
        ...(decision === "approve" ? { body: {} } : {}),
      });
      await refreshApprovals();
    } catch (err) {
      setError(message(err));
      void refresh();
    } finally {
      setDeciding(null);
    }
  }

  const row = step >= 1 && step <= pillars.length ? pillars[step - 1] : undefined;

  return (
    <div className="space-y-4">
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Stepper
        steps={steps}
        current={step}
        onBack={() => setStep((s) => Math.max(0, s - 1))}
        onContinue={() => void onContinue()}
        continueLabel={step === summaryStep ? "Finish review" : undefined}
        continueLoading={busy}
      >
        {step === 0 ? (
          <section aria-label="Overview" className="space-y-4">
            {review.aiDraftStatus === "FAILED" ? (
              <Notice tone="neutral">
                AI is paused. Your numbers are below; the review works without it.
              </Notice>
            ) : null}
            <div className="grid grid-cols-2 gap-4 tablet:grid-cols-3">
              <Stat label="Tasks done" value={o.tasksDone} />
              <Stat label="Slipped" value={o.tasksSlipped} />
              <Stat label="Habits" value={`${o.habitsDone} of ${o.habitsDue}`} />
              <Stat label="One Thing done" value={`${o.oneThingDone} of ${o.oneThingSet} days`} />
              <Stat label="Journal days" value={o.journalDays} />
            </div>
          </section>
        ) : null}

        {row ? (
          <PillarStep
            key={row.pillarId}
            index={step - 1}
            total={pillars.length}
            row={row}
            stats={statsOf.get(row.pillarId)}
            draft={draftOf.get(row.pillarKey)}
            draftStatus={review.aiDraftStatus}
            form={answersOf(answers.form, row.pillarId)}
            onChange={(f) => answers.patch(toAnswers(row.pillarId, f))}
            clashNotice={(field, label) => {
              const key = keyOf(row.pillarId, field);
              if (!answers.clashes.includes(key)) return null;
              const other = answers.base[key];
              return (
                <ClashNotice
                  label={label}
                  other={field === "score" && other !== null ? `${other}/10` : String(other ?? "")}
                  onKeepMine={() => answers.choose(key, "mine")}
                  onUseOther={() => answers.choose(key, "other")}
                />
              );
            }}
            onSkip={() => {
              // While Continue is saving, this step is still on screen: a Skip would drop its answers.
              if (busy) return;
              FIELDS.forEach((f) => answers.choose(keyOf(row.pillarId, f), "other"));
              setStep((s) => s + 1);
            }}
            onRetryDraft={() => void retryDraft()}
            retrying={retrying}
          />
        ) : null}

        {step === focusStep ? (
          <fieldset className="space-y-3">
            <legend className="text-body">
              Which pillars matter most next week? Pick up to {MAX_FOCUS_PILLARS}.
            </legend>
            <ul className="divide-y divide-line rounded-md border border-line">
              {pillars.map((p) => {
                const checked = focus.includes(p.pillarKey);
                return (
                  <li key={p.pillarId} className="flex items-center gap-3 p-2">
                    <input
                      id={`focus-${p.pillarKey}`}
                      type="checkbox"
                      className="size-4 accent-[var(--color-accent)]"
                      checked={checked}
                      disabled={!checked && focus.length >= MAX_FOCUS_PILLARS}
                      onChange={(e) =>
                        nextFocus.patch({
                          keys: e.target.checked
                            ? [...focus, p.pillarKey]
                            : focus.filter((k) => k !== p.pillarKey),
                        })
                      }
                    />
                    <label htmlFor={`focus-${p.pillarKey}`} className="flex-1 text-body">
                      {p.name}
                    </label>
                  </li>
                );
              })}
            </ul>
            {nextFocus.clashes.includes("keys") ? (
              <ClashNotice
                label="Next week's focus"
                other={pillars
                  .filter((p) => nextFocus.base.keys.includes(p.pillarKey))
                  .map((p) => p.name)
                  .join(", ")}
                onKeepMine={() => nextFocus.choose("keys", "mine")}
                onUseOther={() => nextFocus.choose("keys", "other")}
              />
            ) : null}
          </fieldset>
        ) : null}

        {step === tasksStep ? (
          <section aria-label="Proposed tasks" className="space-y-3">
            {review.proposals.length === 0 ? (
              <p className="text-body text-ink-muted">
                {review.aiDraftStatus === "PENDING"
                  ? "The AI is still drafting; proposed tasks appear here when it's done."
                  : "No proposed tasks this week."}
              </p>
            ) : (
              review.proposals.map((p) =>
                p.status === "PENDING" ? (
                  <ApprovalCard
                    key={p.id}
                    eyebrow={eyebrowFor(p)}
                    title={p.title}
                    reason={p.reason}
                    sourceLabel="This review"
                    expiresLabel={`Expires ${formatRelativeDay(todayIst(new Date(p.expiresAt))).toLowerCase()}`}
                    onApprove={() => void decide(p.id, "approve")}
                    onReject={() => void decide(p.id, "reject")}
                    busy={deciding === p.id}
                  />
                ) : (
                  <p key={p.id} className="flex items-center justify-between gap-2 text-body">
                    <span>{p.title}</span>
                    <StatusChip tone={p.status === "APPROVED" ? "ok" : "neutral"}>
                      {DECIDED[p.status] ?? p.status}
                    </StatusChip>
                  </p>
                ),
              )
            )}
          </section>
        ) : null}

        {step === summaryStep ? (
          <section aria-label="Summary" className="space-y-4">
            <p className="text-body">
              Finishing saves the review and updates each pillar&apos;s score and status.
            </p>
            <ul className="divide-y divide-line rounded-md border border-line">
              {pillars.map((p) => {
                const f = answersOf(answers.form, p.pillarId);
                return (
                  <li
                    key={p.pillarId}
                    className="flex items-center justify-between gap-2 p-2 text-body"
                  >
                    <span>{p.name}</span>
                    <span className="tabular text-ink-muted">
                      {f.score !== null ? `${f.score}/10` : "Not rated"}
                    </span>
                  </li>
                );
              })}
            </ul>
            <div className="space-y-1">
              <h3 className="text-subheading font-semibold">Next week&apos;s focus</h3>
              <FocusChips review={{ ...review, focusPillars: focus }} />
            </div>
          </section>
        ) : null}
      </Stepper>
    </div>
  );
}
