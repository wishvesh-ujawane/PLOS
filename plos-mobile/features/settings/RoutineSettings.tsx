import { WORK_MODES, type WorkMode } from "@/lib/planning";
import { router } from "expo-router";
import { useState } from "react";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { ChoiceField } from "~/components/ui/Fields";
import { Notice } from "~/components/ui/Notice";
import { useToast } from "~/components/ui/Toast";
import { WORK_MODE_NAMES } from "~/features/planning/schemas";
import { EditClashes, type FieldWords } from "~/features/shared/ChangedElsewhere";
import { useEdits } from "~/features/shared/use-edits";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { errorText, useMe, useOnline, useSettingsChanges, type Me } from "./hooks";

const WEEKDAYS = [
  ["1", "Monday"],
  ["2", "Tuesday"],
  ["3", "Wednesday"],
  ["4", "Thursday"],
  ["5", "Friday"],
  ["6", "Saturday"],
  ["7", "Sunday"],
] as const;
const DAY_WORDS: FieldWords<Me["workModeByWeekday"]> = Object.fromEntries(
  WEEKDAYS.map(([key, label]) => [
    key,
    [`type of ${label}`, (mode: WorkMode) => WORK_MODE_NAMES[mode]] as const,
  ]),
);
const CHOICES = WORK_MODES.map((m) => ({ value: m, label: WORK_MODE_NAMES[m] }));

/**
 * Profile & routine (FR-PLN-01..02, FR-PLN-11): the work week and routine
 * suggestions. The blocks of each day type are edited on the web.
 */
export function RoutineSection() {
  const me = useMe();
  return (
    <>
      <QueryRegion query={me} what="your work week" isEmpty={() => false} empty={null}>
        {(m) => <WorkWeekCard saved={m.user.workModeByWeekday} />}
      </QueryRegion>
      <SuggestionsCard />
      <Card>
        <AppText variant="small" tone="inkMuted">
          The blocks of each day type are added and changed on the PLOS website.
        </AppText>
      </Card>
    </>
  );
}

function WorkWeekCard({ saved }: { saved: Me["workModeByWeekday"] }) {
  const { online, hint } = useOnline();
  const changes = useSettingsChanges();
  const toast = useToast();
  // Only the changed days are kept, so a refresh never drops them (edits.ts).
  const edits = useEdits(saved, "work-week");
  const modes = edits.form;
  const [error, setError] = useState<string | null>(null);
  return (
    <Card>
      <AppText variant="heading" strong accessibilityRole="header">
        Work week
      </AppText>
      <AppText variant="small" tone="inkMuted">
        Each day starts with this type. You can still change a single day on the Planning page.
      </AppText>
      <EditClashes
        edits={edits}
        about="Work week"
        disabled={changes.me.isPending}
        words={DAY_WORDS}
      />
      {WEEKDAYS.map(([key, label]) => (
        <ChoiceField<WorkMode>
          key={key}
          label={label}
          value={modes[key] ?? "WFH"}
          choices={CHOICES}
          onChange={(mode) => edits.patch({ [key]: mode })}
        />
      ))}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Button
        label="Save work week"
        disabled={!online || edits.changed.length === 0 || edits.changedElsewhere.length > 0}
        accessibilityHint={hint}
        loading={changes.me.isPending}
        onPress={() => {
          setError(null);
          changes.me.mutate(
            { workModeByWeekday: modes },
            {
              onSuccess: () => {
                edits.saved(modes, modes);
                toast("Work week saved");
              },
              onError: (e) => setError(errorText(e)),
            },
          );
        }}
      />
    </Card>
  );
}

function SuggestionsCard() {
  const { online, hint } = useOnline();
  const changes = useSettingsChanges();
  const [error, setError] = useState<string | null>(null);
  const result = changes.suggestRoutine.data;
  return (
    <Card>
      <AppText variant="heading" strong accessibilityRole="header">
        Suggestions
      </AppText>
      <AppText variant="small" tone="inkMuted">
        PLOS looks at your goals, habits and how you work best, and suggests blocks to add or move.
        Nothing changes until you approve each one. It never deletes a block.
      </AppText>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {result ? (
        <Notice
          tone={result.proposals.length > 0 ? "success" : "neutral"}
          action={
            result.proposals.length > 0 ? (
              <Button
                label="Review in Approvals"
                variant="ghost"
                onPress={() => router.push("/approvals")}
              />
            ) : undefined
          }
        >
          {(result.proposals.length > 0
            ? `${result.proposals.length} ${result.proposals.length === 1 ? "suggestion is" : "suggestions are"} waiting for you.`
            : "Your routine already fits. Nothing to suggest right now.") +
            (result.aiStatus === "FALLBACK"
              ? " AI is paused, so only habits with a time were placed."
              : "")}
        </Notice>
      ) : null}
      <Button
        label="Suggest improvements"
        variant="secondary"
        disabled={!online}
        accessibilityHint={hint}
        loading={changes.suggestRoutine.isPending}
        onPress={() => {
          setError(null);
          changes.suggestRoutine.mutate(undefined, { onError: (e) => setError(errorText(e)) });
        }}
      />
    </Card>
  );
}
