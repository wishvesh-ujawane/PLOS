import { formatDay, todayIst, weekStart } from "@/lib/dates";
import { PILLARS, type PillarKey } from "@/lib/pillars";
import { MAX_FOCUS_PILLARS } from "@/lib/reviews";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { FilterChip, StatusChip } from "~/components/ui/Chip";
import { EmptyState } from "~/components/ui/EmptyState";
import { Field } from "~/components/ui/Field";
import { ListRow } from "~/components/ui/ListRow";
import { Notice } from "~/components/ui/Notice";
import { useToast } from "~/components/ui/Toast";
import { ChangedElsewhere } from "~/features/shared/ChangedElsewhere";
import { keepMine, withChange, withoutEdit, type Draft } from "~/features/shared/edits";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { ApiError } from "~/lib/api/client";
import { useSyncStatus } from "~/lib/sync/provider";
import { radius, size, space, useTheme } from "~/lib/theme";
import {
  formFromPillar,
  NO_DRAFT,
  pillarBody,
  toDecide,
  unsavedPillars,
  type PillarForm,
  type ReviewDrafts,
} from "./form";
import {
  useReview,
  useReviewChanges,
  useReviewHistory,
  type Review,
  type ReviewPillar,
} from "./hooks";

const NEEDS_CONNECTION = "Needs a connection";
const DECIDE_FIRST = "This pillar changed somewhere else. Pick which answer to keep, then go on.";
const ANSWER_NAMES: Record<keyof PillarForm, string> = {
  score: "score",
  nowText: "“Now” text",
  targetText: "“Target” text",
  nextText: "“Next” text",
};
const errorText = (err: unknown) =>
  err instanceof ApiError ? err.message : "Couldn't save. Try again.";

/** Weekly reviews (PRD FR-REV-*, DESIGN §14.6): this week's review and the history. */
export function ReviewsScreen() {
  const today = todayIst();
  const history = useReviewHistory();
  const changes = useReviewChanges(null);
  const { online } = useSyncStatus();
  const [error, setError] = useState<string | null>(null);
  const items = history.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <>
      <Button
        label="Review this week"
        disabled={!online}
        loading={changes.start.isPending}
        accessibilityHint={online ? undefined : NEEDS_CONNECTION}
        onPress={() =>
          changes.start.mutate(weekStart(today), {
            onSuccess: (r) => router.push(`/reviews/${r.id}`),
            onError: (err) => setError(errorText(err)),
          })
        }
      />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Card>
        <QueryRegion
          query={{ ...history, data: history.data ? items : undefined }}
          what="your reviews"
          isEmpty={(l) => l.length === 0}
          empty={
            <EmptyState
              title="No reviews yet."
              explanation="A weekly review takes about 15 minutes."
            />
          }
        >
          {(list) =>
            list.map((r, index) => (
              <ListRow
                key={r.id}
                first={index === 0}
                title={`Week of ${formatDay(r.weekStart)}`}
                secondary={[
                  r.averageScore !== null ? `Average ${r.averageScore.toFixed(1)}` : null,
                  r.focusPillars.map((k) => PILLARS[k].name).join(", ") || null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                trailing={
                  <StatusChip
                    label={r.status === "FINAL" ? "Final" : "Draft"}
                    tone={r.status === "FINAL" ? "accent" : "attention"}
                  />
                }
                onPress={() => router.push(`/reviews/${r.id}`)}
              />
            ))
          }
        </QueryRegion>
        {history.hasNextPage ? (
          <Button
            label="Load more"
            variant="secondary"
            disabled={!online}
            accessibilityHint={online ? undefined : NEEDS_CONNECTION}
            loading={history.isFetchingNextPage}
            onPress={() => void history.fetchNextPage()}
          />
        ) : null}
      </Card>
    </>
  );
}

/** One review (`/reviews/[id]`, full screen): the week, a step per pillar, focus, finalise. */
export function ReviewScreen({ id }: { id: string }) {
  const review = useReview(id);
  return (
    <QueryRegion query={review} what="this review" isEmpty={() => false} empty={null}>
      {(r) => <ReviewFlow key={r.id} review={r} />}
    </QueryRegion>
  );
}

/**
 * The review step by step (DESIGN §14.10). The answers live here, not in the
 * steps: Continue saves the pillar and moves on, Back keeps everything, and
 * finalising first saves whatever isn't saved yet.
 */
function ReviewFlow({ review }: { review: Review }) {
  const { online } = useSyncStatus();
  const changes = useReviewChanges(review.id);
  const toast = useToast();
  const [step, setStep] = useState(0);
  const [drafts, setDrafts] = useState<ReviewDrafts>({});
  /** `null` until the owner picks, so a focus saved elsewhere still shows. */
  const [pickedFocus, setPickedFocus] = useState<PillarKey[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const final = review.status === "FINAL";
  const pillarSteps = review.pillars.length;
  const last = pillarSteps + 1;
  const o = review.weekStats.overall;
  const focus = pickedFocus ?? review.focusPillars;
  const row = review.pillars[step - 1];
  const draftOf = (pillar: ReviewPillar) => drafts[pillar.pillarId] ?? NO_DRAFT;
  const setDraft = (
    pillar: ReviewPillar,
    change: (draft: Draft<PillarForm>) => Draft<PillarForm>,
  ) =>
    setDrafts((all) => ({ ...all, [pillar.pillarId]: change(all[pillar.pillarId] ?? NO_DRAFT) }));

  async function savePillar(pillar: ReviewPillar) {
    const body = pillarBody(review, pillar, draftOf(pillar));
    if (!body) return;
    await changes.savePillar.mutateAsync({ pillarId: pillar.pillarId, body });
    // Saved, so the step shows the saved answers and later edits start from them.
    setDraft(pillar, () => NO_DRAFT);
  }

  async function whileBusy(work: () => Promise<void>) {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      await work();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  function onContinue() {
    // Offline or already final there's nothing to send; the answers stay held here.
    if (!row || final || !online) return setStep((s) => s + 1);
    if (toDecide(row, draftOf(row)).length > 0) return setError(DECIDE_FIRST);
    void whileBusy(async () => {
      await savePillar(row);
      setStep((s) => s + 1);
    });
  }

  function skip(pillar: ReviewPillar) {
    if (busy) return;
    setError(null);
    setDraft(pillar, () => NO_DRAFT);
    setStep((s) => s + 1);
  }

  const saveFocus = () =>
    whileBusy(async () => {
      await changes.focus.mutateAsync(focus);
      toast("Focus saved");
    });

  // Anything that can't be saved stops here with its reason, so the review is never
  // finalised without an answer or the focus that was picked.
  const finalise = () => {
    const undecided = review.pillars.findIndex((p) => toDecide(p, draftOf(p)).length > 0);
    if (undecided >= 0) {
      setStep(undecided + 1);
      return setError(DECIDE_FIRST);
    }
    return whileBusy(async () => {
      for (const pillar of unsavedPillars(review, drafts)) await savePillar(pillar);
      if (pickedFocus) await changes.focus.mutateAsync(pickedFocus);
      await changes.finalise.mutateAsync();
      toast("Review finalised");
      router.back();
    });
  };

  return (
    <>
      <AppText
        variant="small"
        tone="inkMuted"
      >{`Week of ${formatDay(review.weekStart)} · step ${step + 1} of ${last + 1}`}</AppText>
      {final ? (
        <Notice tone="success">This review is final. It&apos;s shown as it was saved.</Notice>
      ) : null}
      {!online && !final ? (
        <Notice>
          Reviewing needs a connection. You can read what&apos;s saved, and answers you&apos;ve
          written stay here until you&apos;re back online.
        </Notice>
      ) : null}
      {review.aiDraftStatus === "PENDING" ? (
        <Notice>PLOS is writing a draft for each pillar…</Notice>
      ) : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {step === 0 ? (
        <Card>
          <AppText variant="heading" strong accessibilityRole="header">
            Your week
          </AppText>
          <AppText>{`Tasks: ${o.tasksDone} done, ${o.tasksSlipped} slipped`}</AppText>
          <AppText>{`Habits: ${o.habitsDone} of ${o.habitsDue}`}</AppText>
          <AppText>{`One Thing: done ${o.oneThingDone} of ${o.oneThingSet} days`}</AppText>
          <AppText>{`Journal: ${o.journalDays} days`}</AppText>
          {review.aiDraftStatus === "FAILED" && !final ? (
            <Button
              label="Write the draft again"
              variant="ghost"
              disabled={!online}
              accessibilityHint={online ? undefined : NEEDS_CONNECTION}
              loading={changes.redraft.isPending}
              onPress={() =>
                changes.redraft.mutate(undefined, { onError: (e) => setError(errorText(e)) })
              }
            />
          ) : null}
        </Card>
      ) : null}
      {row ? (
        <PillarStep
          key={row.id}
          review={review}
          row={row}
          form={{ ...formFromPillar(row), ...draftOf(row).edits }}
          undecided={final ? [] : toDecide(row, draftOf(row))}
          disabled={final || busy}
          onChange={(change) =>
            setDraft(row, (draft) => withChange(draft, formFromPillar(row), change))
          }
          onKeepMine={(key) => {
            setError(null);
            setDraft(row, (draft) => keepMine(draft, formFromPillar(row), key));
          }}
          onUseLatest={(key) => {
            setError(null);
            setDraft(row, (draft) => withoutEdit(draft, key));
          }}
          onSkip={final ? undefined : () => skip(row)}
        />
      ) : null}
      {step === last ? (
        <Card>
          <AppText variant="heading" strong accessibilityRole="header">
            Next week&apos;s focus
          </AppText>
          <AppText tone="inkMuted">
            {final ? "The pillars you picked." : "Pick up to three pillars."}
          </AppText>
          <View style={styles.chips}>
            {review.pillars.map((p) => (
              <FilterChip
                key={p.pillarKey}
                label={p.name}
                selected={focus.includes(p.pillarKey)}
                onPress={() => {
                  if (final || busy) return;
                  if (focus.includes(p.pillarKey))
                    setPickedFocus(focus.filter((k) => k !== p.pillarKey));
                  else if (focus.length < MAX_FOCUS_PILLARS)
                    setPickedFocus([...focus, p.pillarKey]);
                }}
              />
            ))}
          </View>
          {final ? null : (
            <>
              <Button
                label="Save focus"
                variant="secondary"
                disabled={!online || busy}
                accessibilityHint={online ? undefined : NEEDS_CONNECTION}
                onPress={() => void saveFocus()}
              />
              <Button
                label="Finalise the review"
                disabled={!online}
                loading={busy}
                accessibilityHint={
                  online
                    ? "Saves your focus and copies scores and status text to your pillars"
                    : NEEDS_CONNECTION
                }
                onPress={() => void finalise()}
              />
            </>
          )}
        </Card>
      ) : null}
      <View style={styles.nav}>
        {step > 0 ? (
          <Button
            label="Back"
            variant="ghost"
            disabled={busy}
            onPress={() => {
              setError(null);
              setStep((s) => s - 1);
            }}
          />
        ) : null}
        {step < last ? <Button label="Continue" loading={busy} onPress={onContinue} /> : null}
      </View>
    </>
  );
}

function PillarStep({
  review,
  row,
  form,
  undecided,
  disabled,
  onChange,
  onKeepMine,
  onUseLatest,
  onSkip,
}: {
  review: Review;
  row: ReviewPillar;
  form: PillarForm;
  /** Answers whose saved value changed while they were being written. */
  undecided: readonly (keyof PillarForm)[];
  disabled: boolean;
  onChange: (change: Partial<PillarForm>) => void;
  onKeepMine: (key: keyof PillarForm) => void;
  onUseLatest: (key: keyof PillarForm) => void;
  onSkip: (() => void) | undefined;
}) {
  const { colors } = useTheme();
  const stats = review.weekStats.pillars.find((p) => p.pillarKey === row.pillarKey);
  const draft = review.aiDraft?.pillars.find((p) => p.pillarKey === row.pillarKey);
  return (
    <Card>
      <AppText variant="heading" strong accessibilityRole="header">
        {row.name}
      </AppText>
      {stats ? (
        <AppText variant="small" tone="inkMuted">
          {[
            `${stats.tasksDone} tasks done, ${stats.tasksSlipped} slipped`,
            `habits ${stats.habitsDone} of ${stats.habitsDue}`,
            ...stats.metrics.map((m) => `${m.label} ${m.value}`),
          ].join(" · ")}
        </AppText>
      ) : null}
      {draft ? (
        <View style={[styles.draft, { borderLeftColor: colors.accentLine }]}>
          <AppText variant="small" strong tone="inkMuted">
            AI draft
          </AppText>
          {/* Plain text only (AGENTS §11). */}
          <AppText>{draft.summary}</AppText>
          {draft.next ? <AppText variant="small">{`Next: ${draft.next}`}</AppText> : null}
        </View>
      ) : null}
      {undecided.map((key) => (
        <ChangedElsewhere
          key={key}
          what={ANSWER_NAMES[key]}
          about={row.name}
          latest={String(formFromPillar(row)[key] ?? "")}
          disabled={disabled}
          onKeepMine={() => onKeepMine(key)}
          onUseLatest={() => onUseLatest(key)}
        />
      ))}
      <AppText variant="small" strong>
        Score (1–10)
      </AppText>
      <View
        style={styles.scores}
        accessibilityRole="radiogroup"
        accessibilityLabel={`${row.name} score`}
      >
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <Pressable
            key={n}
            accessibilityRole="radio"
            accessibilityLabel={`${n} out of 10`}
            accessibilityState={{ checked: form.score === n, disabled }}
            disabled={disabled}
            hitSlop={(size.touch - SCORE) / 2}
            style={[
              styles.score,
              form.score === n
                ? { backgroundColor: colors.accentSoft, borderColor: colors.accent }
                : { borderColor: colors.line },
            ]}
            onPress={() => onChange({ score: n })}
          >
            <AppText strong={form.score === n} tone={form.score === n ? "accent" : "ink"}>
              {String(n)}
            </AppText>
          </Pressable>
        ))}
      </View>
      {(["nowText", "targetText", "nextText"] as const).map((k) => (
        <Field
          key={k}
          label={k === "nowText" ? "Now" : k === "targetText" ? "Target" : "Next"}
          value={form[k]}
          multiline
          maxLength={500}
          editable={!disabled}
          onChangeText={(v) => onChange({ [k]: v })}
        />
      ))}
      {onSkip ? (
        <Button
          label="Skip this pillar"
          variant="ghost"
          disabled={disabled}
          accessibilityHint="Leaves this pillar as it was"
          onPress={onSkip}
        />
      ) : null}
    </Card>
  );
}

const SCORE = 40;
const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  nav: { flexDirection: "row", justifyContent: "flex-end", gap: space[2] },
  draft: { borderLeftWidth: size.focusRing, paddingLeft: space[3], gap: space[1] },
  scores: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  score: {
    width: SCORE,
    height: SCORE,
    borderRadius: radius.md,
    borderWidth: size.border,
    alignItems: "center",
    justifyContent: "center",
  },
});
