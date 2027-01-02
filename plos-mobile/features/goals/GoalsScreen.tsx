import { addDays, formatDay, todayIst } from "@/lib/dates";
import { GOAL_HORIZONS, HORIZON_LABELS, STATUS_LABELS } from "@/lib/goals";
import { goalCreateSchema } from "@/lib/validations/goal";
import { router } from "expo-router";
import { Trash2 } from "lucide-react-native";
import { useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { StatusChip } from "~/components/ui/Chip";
import { EmptyState } from "~/components/ui/EmptyState";
import { Field } from "~/components/ui/Field";
import { ChoiceField, DateField, SwitchField } from "~/components/ui/Fields";
import { IconButton } from "~/components/ui/IconButton";
import { ListRow } from "~/components/ui/ListRow";
import { Notice } from "~/components/ui/Notice";
import { Progress } from "~/components/ui/Progress";
import { RoundCheck } from "~/components/ui/RoundCheck";
import { Sheet } from "~/components/ui/Sheet";
import { useToast } from "~/components/ui/Toast";
import { EditClashes } from "~/features/shared/ChangedElsewhere";
import { useEdits } from "~/features/shared/use-edits";
import { useSaving } from "~/features/shared/use-save-edit";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { closeIfAllowed } from "~/features/tasks/TaskSheets";
import { usePillarOptions } from "~/features/tasks/hooks";
import { ApiError } from "~/lib/api/client";
import { useSyncActions, useSyncStatus } from "~/lib/sync/provider";
import { space } from "~/lib/theme";
import { useGoalChanges, useGoals } from "./hooks";
import { editGoal, setCriterionMet, type Goal } from "./schemas";

const STATUS_TONE = { ON_TRACK: "accent", AT_RISK: "attention", OFF_TRACK: "danger" } as const;
const NEEDS_CONNECTION = "Needs a connection";
const SAVE_FAILED = "Couldn't save that on this phone. Try again.";

function errorText(err: unknown): string {
  return err instanceof ApiError ? err.message : "Couldn't do that. Try again.";
}

/** Goals (PRD FR-GOL-*, DESIGN §14.3): by pillar, with status, progress and criteria. */
export function GoalsScreen() {
  const [showArchived, setShowArchived] = useState(false);
  const { query, goals } = useGoals(showArchived);
  const pillars = usePillarOptions();
  const { online } = useSyncStatus();
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const open = goals.find((g) => g.id === openId) ?? null;
  const groups = [
    ...(pillars.data ?? []).map((p) => ({ key: p.id, label: p.name })),
    { key: "", label: "No pillar" },
  ];

  return (
    <>
      <Button
        label="New goal"
        disabled={!online}
        accessibilityHint={online ? undefined : NEEDS_CONNECTION}
        onPress={() => setCreating(true)}
      />
      <SwitchField label="Show archived and done" value={showArchived} onChange={setShowArchived} />
      <QueryRegion
        query={{ ...query, data: query.data ? goals : undefined }}
        what="your goals"
        isEmpty={(list) => list.length === 0}
        empty={
          <Card>
            <EmptyState
              title="No goals yet."
              explanation="Set one goal per pillar that matters this year."
            />
          </Card>
        }
      >
        {(list) =>
          groups.map((group) => {
            const items = list.filter((g) => (g.pillarId ?? "") === group.key);
            if (items.length === 0) return null;
            return (
              <Card key={group.key || "none"}>
                <AppText variant="eyebrow" strong tone="inkMuted" accessibilityRole="header">
                  {group.label.toUpperCase()}
                </AppText>
                {items.map((g, index) => (
                  <View key={g.id} style={styles.goal}>
                    <ListRow
                      first={index === 0}
                      title={g.title}
                      secondary={[
                        HORIZON_LABELS[g.horizon],
                        g.targetDate ? `By ${formatDay(g.targetDate)}` : null,
                        g.criteria.length > 0
                          ? `${g.criteria.filter((c) => c.metAt).length} of ${g.criteria.length} criteria met`
                          : null,
                        g.completedAt ? "Done" : g.archivedAt ? "Archived" : null,
                        g.waiting ? "Waiting to sync" : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                      trailing={
                        g.status ? (
                          <StatusChip
                            label={STATUS_LABELS[g.status]}
                            tone={STATUS_TONE[g.status]}
                          />
                        ) : null
                      }
                      onPress={() => setOpenId(g.id)}
                    />
                    <Progress
                      label={`${g.title} progress`}
                      value={g.progress / 100}
                      caption={`${g.progress}%`}
                    />
                  </View>
                ))}
              </Card>
            );
          })
        }
      </QueryRegion>
      <GoalSheet goal={open} onClose={() => setOpenId(null)} />
      <NewGoalSheet open={creating} onClose={() => setCreating(false)} />
    </>
  );
}

/** A goal's details and actions: progress, criteria, done, archive, plan, edit, delete. */
function GoalSheet({ goal, onClose }: { goal: Goal | null; onClose: () => void }) {
  const { queueChange } = useSyncActions();
  const { online } = useSyncStatus();
  const changes = useGoalChanges();
  const toast = useToast();
  // Fields not typed in follow the saved goal, so an old value is never saved back.
  const edits = useEdits(
    { current: String(goal?.currentValue ?? goal?.progress ?? ""), title: goal?.title ?? "" },
    goal?.id ?? null,
  );
  const {
    form: { current, title },
    patch: patchForm,
    reopened,
  } = edits;
  const saving = useSaving(goal?.id ?? null);
  const [criterion, setCriterion] = useState("");
  const [error, setError] = useState<string | null>(null);
  if (reopened) {
    setCriterion("");
    setError(null);
  }
  if (!goal)
    return (
      <Sheet open={false} title="" onClose={onClose}>
        {null}
      </Sheet>
    );
  const manual = goal.measure === "MANUAL";
  const byValue = goal.targetValue !== null;

  /** `from` is given by the two fields below; the buttons apply to the goal as it is. */
  async function edit(
    patch: Parameters<typeof editGoal.build>[0]["patch"],
    done: string,
    from?: Goal,
  ): Promise<boolean> {
    if (!goal) return false;
    setError(null);
    try {
      await queueChange(editGoal, { id: goal.id, title: goal.title, patch, from });
      toast(done);
      return true;
    } catch {
      setError(SAVE_FAILED);
      return false;
    }
  }

  async function saveTitle() {
    if (!goal) return;
    const stored = title.trim();
    if (await edit({ title: stored }, "Saved", goal))
      edits.saved(edits.form, { ...edits.form, title: stored }, ["title"]);
  }

  async function saveProgress() {
    if (!goal) return;
    const n = Number(current);
    if (!current.trim() || !Number.isFinite(n) || n < 0)
      return setError(byValue ? "Use 0 or more." : "Use 0 to 100.");
    if (!byValue && (n > 100 || !Number.isInteger(n))) return setError("Use 0 to 100.");
    if (await edit(byValue ? { currentValue: n } : { progress: n }, "Progress saved", goal))
      edits.saved(edits.form, { ...edits.form, current: String(n) }, ["current"]);
  }

  const allMet = goal.criteria.length > 0 && goal.criteria.every((c) => c.metAt);
  const typed = edits.changed.length > 0 || criterion.trim() !== "";
  return (
    <Sheet
      open
      title={goal.title}
      onClose={() => void closeIfAllowed(typed, onClose)}
      busy={saving.pending}
    >
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <EditClashes
        edits={edits}
        about={goal.title}
        words={{ current: "progress", title: "title" }}
      />
      <Progress
        label="Progress"
        value={goal.progress / 100}
        caption={`${goal.progress}%${goal.status ? ` · ${STATUS_LABELS[goal.status]}` : ""}`}
      />
      {goal.description ? <AppText tone="inkMuted">{goal.description}</AppText> : null}
      {manual ? (
        <View style={styles.row}>
          <View style={styles.grow}>
            <Field
              label={
                byValue
                  ? `Current value${goal.unit ? ` (${goal.unit})` : ""} of ${goal.targetValue}`
                  : "Progress (%)"
              }
              value={current}
              keyboardType="decimal-pad"
              onChangeText={(next) => patchForm({ current: next })}
            />
          </View>
          <Button
            label="Save"
            variant="secondary"
            disabled={edits.changedElsewhere.includes("current")}
            onPress={() => void saveProgress()}
          />
        </View>
      ) : (
        <AppText variant="small" tone="inkMuted">
          Progress comes from its linked measure.
        </AppText>
      )}
      <AppText variant="subheading" strong accessibilityRole="header">
        Done when
      </AppText>
      {goal.criteria.length === 0 ? (
        <AppText variant="small" tone="inkMuted">
          No criteria yet.
        </AppText>
      ) : null}
      {goal.criteria.map((c) => (
        <View key={c.id} style={styles.row}>
          <RoundCheck
            checked={c.metAt !== null}
            label={`'${c.text}' ${c.metAt ? "not met" : "met"}`}
            onChange={(met) =>
              void queueChange(setCriterionMet, { id: c.id, text: c.text, met }).catch(() =>
                setError(SAVE_FAILED),
              )
            }
          />
          <AppText style={styles.grow}>{c.text}</AppText>
          <IconButton
            icon={Trash2}
            label={`Remove '${c.text}'`}
            disabled={!online}
            onPress={() =>
              changes.removeCriterion.mutate(c.id, { onError: (err) => setError(errorText(err)) })
            }
          />
        </View>
      ))}
      {allMet && !goal.completedAt ? (
        <Notice
          tone="success"
          action={
            <Button
              label="Mark goal done"
              variant="ghost"
              onPress={() => void edit({ completed: true }, "Goal done")}
            />
          }
        >
          Every criterion is met. Mark the goal done?
        </Notice>
      ) : null}
      <View style={styles.row}>
        <View style={styles.grow}>
          <Field
            label="Add a criterion"
            value={criterion}
            maxLength={200}
            onChangeText={setCriterion}
          />
        </View>
        <Button
          label="Add"
          variant="secondary"
          disabled={!online || !criterion.trim()}
          accessibilityHint={online ? undefined : NEEDS_CONNECTION}
          onPress={() =>
            changes.addCriterion.mutate(
              { goalId: goal.id, text: criterion.trim() },
              {
                // Kept when it was typed on, or another goal was opened, in the meantime.
                onSuccess: () => setCriterion((now) => (now === criterion ? "" : now)),
                onError: (err) => setError(errorText(err)),
              },
            )
          }
        />
      </View>
      <View style={styles.row}>
        <View style={styles.grow}>
          <Field
            label="Title"
            value={title}
            maxLength={200}
            onChangeText={(next) => patchForm({ title: next })}
          />
        </View>
        <Button
          label="Rename"
          variant="secondary"
          disabled={
            !title.trim() || title.trim() === goal.title || edits.changedElsewhere.includes("title")
          }
          onPress={() => void saveTitle()}
        />
      </View>
      <View style={styles.actions}>
        {goal.completedAt ? (
          <Button
            label="Reopen"
            variant="secondary"
            onPress={() => void edit({ completed: false }, "Goal reopened")}
          />
        ) : (
          <Button
            label="Mark done"
            variant="secondary"
            onPress={() => void edit({ completed: true }, "Goal done")}
          />
        )}
        <Button
          label={goal.archivedAt ? "Restore" : "Archive"}
          variant="ghost"
          onPress={() =>
            void edit(
              { archived: !goal.archivedAt },
              goal.archivedAt ? "Goal restored" : "Goal archived",
            )
          }
        />
        <Button
          label="Plan this goal"
          variant="ghost"
          disabled={!online}
          loading={changes.plan.isPending}
          accessibilityHint={online ? undefined : NEEDS_CONNECTION}
          onPress={() =>
            changes.plan.mutate(goal.id, {
              onSuccess: (r) =>
                toast(
                  r.proposals.length > 0
                    ? `${r.proposals.length} suggestions are waiting`
                    : "Nothing new to suggest",
                  r.proposals.length > 0
                    ? { label: "Review", onPress: () => router.push("/approvals") }
                    : undefined,
                ),
              onError: (err) => setError(errorText(err)),
            })
          }
        />
        <Button
          label="Delete"
          variant="destructive-ghost"
          disabled={!online}
          accessibilityHint={online ? undefined : NEEDS_CONNECTION}
          onPress={() =>
            Alert.alert(`Delete '${goal.title}'?`, "This can't be undone.", [
              { text: "Cancel", style: "cancel" },
              {
                text: "Delete",
                style: "destructive",
                onPress: () =>
                  saving.run(() => changes.remove.mutateAsync(goal.id), {
                    saved: () => {
                      toast("Goal deleted");
                      onClose();
                    },
                    failed: (err) => setError(errorText(err)),
                  }),
              },
            ])
          }
        />
      </View>
    </Sheet>
  );
}

function NewGoalSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const today = todayIst();
  const pillars = usePillarOptions();
  const changes = useGoalChanges();
  const toast = useToast();
  const blank = {
    title: "",
    pillarId: "",
    horizon: "MEDIUM" as Goal["horizon"],
    targetDate: "",
    targetValue: "",
    unit: "",
    criteria: "",
  };
  const saving = useSaving(open ? "new" : null);
  const [form, setForm] = useState(blank);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setForm(blank);
      setFields({});
    }
  }
  const patch = (p: Partial<typeof blank>) => setForm((f) => ({ ...f, ...p }));

  function save() {
    const target = form.targetValue.trim() ? Number(form.targetValue) : null;
    const parsed = goalCreateSchema.safeParse({
      title: form.title,
      pillarId: form.pillarId || null,
      horizon: form.horizon,
      targetDate: form.targetDate.trim() || null,
      measure: "MANUAL",
      targetValue: target,
      unit: form.unit,
      criteria: form.criteria
        .split("\n")
        .map((c) => c.trim())
        .filter(Boolean),
    });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) next[String(issue.path[0])] ??= issue.message;
      return setFields(next);
    }
    setFields({});
    saving.run(() => changes.create.mutateAsync(parsed.data), {
      saved: () => {
        toast("Goal added");
        onClose();
      },
      failed: (err) => setFields({ title: errorText(err) }),
    });
  }

  return (
    <Sheet
      open={open}
      title="New goal"
      onClose={() => void closeIfAllowed(JSON.stringify(form) !== JSON.stringify(blank), onClose)}
      busy={saving.pending}
      footer={<Button label="Add goal" fill loading={saving.pending} onPress={save} />}
    >
      <Field
        label="Title"
        value={form.title}
        maxLength={200}
        error={fields.title}
        onChangeText={(title) => patch({ title })}
      />
      <ChoiceField
        label="Pillar (optional)"
        value={form.pillarId}
        choices={[
          { value: "", label: "No pillar" },
          ...(pillars.data ?? []).map((p) => ({ value: p.id, label: p.name })),
        ]}
        onChange={(pillarId) => patch({ pillarId })}
      />
      <ChoiceField
        label="Horizon"
        value={form.horizon}
        choices={GOAL_HORIZONS.map((h) => ({ value: h, label: HORIZON_LABELS[h] }))}
        onChange={(horizon) => patch({ horizon })}
      />
      <DateField
        label="Target date (optional)"
        value={form.targetDate}
        error={fields.targetDate}
        shortcuts={[
          { label: "In 3 months", value: addDays(today, 91) },
          { label: "In a year", value: addDays(today, 365) },
          { label: "No date", value: "" },
        ]}
        onChange={(targetDate) => patch({ targetDate })}
      />
      <View style={styles.row}>
        <View style={styles.grow}>
          <Field
            label="Target value (optional)"
            value={form.targetValue}
            keyboardType="decimal-pad"
            error={fields.targetValue}
            onChangeText={(targetValue) => patch({ targetValue })}
          />
        </View>
        <View style={styles.grow}>
          <Field
            label="Unit (optional)"
            value={form.unit}
            maxLength={40}
            onChangeText={(unit) => patch({ unit })}
          />
        </View>
      </View>
      <Field
        label="Done when (optional)"
        hint="One criterion per line"
        value={form.criteria}
        multiline
        error={fields.criteria}
        onChangeText={(criteria) => patch({ criteria })}
      />
      <AppText variant="small" tone="inkMuted">
        Goals measured by a habit, a business KPI, a health metric or the Master Planner are set up
        on the web.
      </AppText>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  goal: { gap: space[1], paddingBottom: space[2] },
  row: { flexDirection: "row", alignItems: "flex-end", gap: space[2] },
  grow: { flex: 1 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
});
