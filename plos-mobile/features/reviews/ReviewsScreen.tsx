import { formatDay, todayIst, weekStart } from "@/lib/dates";
import { PILLARS } from "@/lib/pillars";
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
import { QueryRegion } from "~/features/shell/QueryRegion";
import { ApiError } from "~/lib/api/client";
import { useSyncStatus } from "~/lib/sync/provider";
import { radius, size, space, useTheme } from "~/lib/theme";
import {
  useReview,
  useReviewChanges,
  useReviewHistory,
  type Review,
  type ReviewPillar,
} from "./hooks";

const NEEDS_CONNECTION = "Needs a connection";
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

function ReviewFlow({ review }: { review: Review }) {
  const { online } = useSyncStatus();
  const changes = useReviewChanges(review.id);
  const toast = useToast();
  const [step, setStep] = useState(0);
  const [focus, setFocus] = useState<string[]>(review.focusPillars);
  const [error, setError] = useState<string | null>(null);
  const final = review.status === "FINAL";
  const pillarSteps = review.pillars.length;
  const last = pillarSteps + 1;
  const o = review.weekStats.overall;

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
        <Notice>Reviewing needs a connection. You can read what&apos;s saved.</Notice>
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
              onPress={() =>
                changes.redraft.mutate(undefined, { onError: (e) => setError(errorText(e)) })
              }
            />
          ) : null}
        </Card>
      ) : null}
      {step >= 1 && step <= pillarSteps ? (
        <PillarStep
          key={review.pillars[step - 1]?.id}
          review={review}
          row={review.pillars[step - 1]}
          disabled={final || !online}
          onSave={(pillarId, body) =>
            changes.savePillar.mutate(
              { pillarId, body },
              { onSuccess: () => toast("Saved"), onError: (e) => setError(errorText(e)) },
            )
          }
        />
      ) : null}
      {step === last ? (
        <Card>
          <AppText variant="heading" strong accessibilityRole="header">
            Next week&apos;s focus
          </AppText>
          <AppText tone="inkMuted">Pick up to three pillars.</AppText>
          <View style={styles.chips}>
            {review.pillars.map((p) => (
              <FilterChip
                key={p.pillarKey}
                label={p.name}
                selected={focus.includes(p.pillarKey)}
                onPress={() =>
                  setFocus((cur) =>
                    cur.includes(p.pillarKey)
                      ? cur.filter((k) => k !== p.pillarKey)
                      : cur.length < 3
                        ? [...cur, p.pillarKey]
                        : cur,
                  )
                }
              />
            ))}
          </View>
          {final ? null : (
            <>
              <Button
                label="Save focus"
                variant="secondary"
                disabled={!online}
                onPress={() =>
                  changes.focus.mutate(focus, {
                    onSuccess: () => toast("Focus saved"),
                    onError: (e) => setError(errorText(e)),
                  })
                }
              />
              <Button
                label="Finalise the review"
                disabled={!online}
                loading={changes.finalise.isPending}
                accessibilityHint={
                  online ? "Copies scores and status text to your pillars" : NEEDS_CONNECTION
                }
                onPress={() =>
                  changes.finalise.mutate(undefined, {
                    onSuccess: () => {
                      toast("Review finalised");
                      router.back();
                    },
                    onError: (e) => setError(errorText(e)),
                  })
                }
              />
            </>
          )}
        </Card>
      ) : null}
      <View style={styles.nav}>
        {step > 0 ? (
          <Button label="Back" variant="ghost" onPress={() => setStep((s) => s - 1)} />
        ) : null}
        {step < last ? <Button label="Continue" onPress={() => setStep((s) => s + 1)} /> : null}
      </View>
    </>
  );
}

function PillarStep({
  review,
  row,
  disabled,
  onSave,
}: {
  review: Review;
  row: ReviewPillar | undefined;
  disabled: boolean;
  onSave: (pillarId: string, body: Record<string, unknown>) => void;
}) {
  const { colors } = useTheme();
  const [score, setScore] = useState<number | null>(row?.score ?? null);
  const [texts, setTexts] = useState({
    nowText: row?.nowText ?? "",
    targetText: row?.targetText ?? "",
    nextText: row?.nextText ?? "",
  });
  if (!row) return null;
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
            accessibilityState={{ checked: score === n, disabled }}
            disabled={disabled}
            style={[
              styles.score,
              score === n
                ? { backgroundColor: colors.accentSoft, borderColor: colors.accent }
                : { borderColor: colors.line },
            ]}
            onPress={() => setScore(n)}
          >
            <AppText strong={score === n} tone={score === n ? "accent" : "ink"}>
              {String(n)}
            </AppText>
          </Pressable>
        ))}
      </View>
      {(["nowText", "targetText", "nextText"] as const).map((k) => (
        <Field
          key={k}
          label={k === "nowText" ? "Now" : k === "targetText" ? "Target" : "Next"}
          value={texts[k]}
          multiline
          maxLength={500}
          editable={!disabled}
          onChangeText={(v) => setTexts((t) => ({ ...t, [k]: v }))}
        />
      ))}
      {disabled ? null : (
        <Button
          label="Save this pillar"
          variant="secondary"
          onPress={() =>
            onSave(row.pillarId, {
              score,
              nowText: texts.nowText.trim() || null,
              targetText: texts.targetText.trim() || null,
              nextText: texts.nextText.trim() || null,
              ...(draft ? { summary: draft.summary } : {}),
              expectedUpdatedAt: row.updatedAt,
            })
          }
        />
      )}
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
