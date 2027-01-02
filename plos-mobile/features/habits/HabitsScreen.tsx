import { addDays, formatDay, formatMinutes, todayIst } from "@/lib/dates";
import {
  RITUAL_TYPES,
  WEEKDAY_SHORT,
  WORK_MODE_LABELS,
  WORK_MODES,
  isoWeekday,
  weekdaysLabel,
} from "@/lib/habits";
import { MoreHorizontal } from "lucide-react-native";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { FilterChip } from "~/components/ui/Chip";
import { EmptyState } from "~/components/ui/EmptyState";
import { Field } from "~/components/ui/Field";
import { ChoiceField, SwitchField } from "~/components/ui/Fields";
import { IconButton } from "~/components/ui/IconButton";
import { MenuSheet } from "~/components/ui/MenuSheet";
import { Notice } from "~/components/ui/Notice";
import { RoundCheck } from "~/components/ui/RoundCheck";
import { Sheet } from "~/components/ui/Sheet";
import { useToast } from "~/components/ui/Toast";
import { ChooseFirst, EditClashes } from "~/features/shared/ChangedElsewhere";
import { pick } from "~/features/shared/edits";
import { useEdits } from "~/features/shared/use-edits";
import { useSaving } from "~/features/shared/use-save-edit";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { useToday } from "~/features/shell/use-today";
import { closeIfAllowed } from "~/features/tasks/TaskSheets";
import { usePillarOptions } from "~/features/tasks/hooks";
import { ApiError } from "~/lib/api/client";
import { useSyncActions, useSyncStatus, useWaitingChanges } from "~/lib/sync/provider";
import { radius, size, space, useTheme } from "~/lib/theme";
import { checkHabitForm, formFromHabit, type HabitFormValues } from "./form";
import { useHabitChanges, useHabitList, useHabitLogs } from "./hooks";
import { isHabitDone, setHabitDone, waitingTicks, type Habit } from "./schemas";

const STRIP_DAYS = 7;
const NEEDS_CONNECTION = "Needs a connection";

function daysText(h: Habit): string {
  const parts = [
    weekdaysLabel(h.daysOfWeek),
    h.workModes.map((m) => WORK_MODE_LABELS[m]).join(", "),
    h.timeMin !== null ? formatMinutes(h.timeMin) : "",
  ].filter(Boolean);
  return parts.length === 0 ? "Every day" : parts.join(" · ");
}

/** Habits and rituals (PRD FR-HAB-01..02, DESIGN §14.3). Ticks work offline. */
export function HabitsScreen() {
  const { colors } = useTheme();
  const today = useToday();
  const from = addDays(today, -(STRIP_DAYS - 1));
  const [showArchived, setShowArchived] = useState(false);
  const habits = useHabitList(showArchived);
  const logs = useHabitLogs(from, today);
  const waiting = useWaitingChanges();
  const { queueChange } = useSyncActions();
  const { online } = useSyncStatus();
  const changes = useHabitChanges();
  const toast = useToast();
  const [menuFor, setMenuFor] = useState<Habit | null>(null);
  const [form, setForm] = useState<{ habit: Habit | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ticks = waitingTicks(waiting);
  const logged = new Set((logs.data ?? []).map((l) => `${l.habitId}:${l.date}`));
  const days = Array.from({ length: STRIP_DAYS }, (_, i) => addDays(from, i));

  // The day the saved list is about: offline after midnight, that's still yesterday.
  const asOf = habits.data ? todayIst(new Date(habits.dataUpdatedAt)) : today;
  const isDone = (h: Habit, day: string) => isHabitDone(h, day, asOf, ticks, logged);

  async function setDone(h: Habit, day: string, done: boolean) {
    setError(null);
    try {
      await queueChange(setHabitDone, { id: h.id, title: h.title, date: day, done });
    } catch {
      setError("Couldn't save that on this phone. Try again.");
    }
  }

  const failed = (err: unknown) =>
    setError(err instanceof ApiError ? err.message : "Couldn't save. Try again.");

  function confirmDelete(h: Habit) {
    Alert.alert(
      `Delete '${h.title}'?`,
      "Its history is deleted too. Archive it to keep the history.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () =>
            changes.remove.mutate(h.id, {
              onSuccess: () => toast("Habit deleted"),
              onError: failed,
            }),
        },
      ],
    );
  }

  return (
    <>
      <View style={styles.header}>
        <Button
          label="New habit"
          disabled={!online}
          accessibilityHint={online ? undefined : NEEDS_CONNECTION}
          onPress={() => setForm({ habit: null })}
        />
        <SwitchField label="Show archived" value={showArchived} onChange={setShowArchived} />
      </View>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Card>
        <QueryRegion
          query={habits}
          what="your habits"
          isEmpty={(list) => list.length === 0}
          empty={
            <EmptyState
              title="No habits yet."
              explanation="Add a small daily action, like a 10-minute walk."
            />
          }
        >
          {(list) =>
            list.map((h, index) => {
              const archived = h.archivedAt !== null;
              return (
                <View
                  key={h.id}
                  style={[
                    styles.habit,
                    index > 0 && { borderTopWidth: size.border, borderTopColor: colors.line },
                  ]}
                >
                  <View style={styles.top}>
                    {archived ? null : (
                      <RoundCheck
                        checked={isDone(h, today)}
                        label={`'${h.title}' done today`}
                        onChange={(on) => void setDone(h, today, on)}
                      />
                    )}
                    <View style={styles.grow}>
                      <AppText strong tone={archived ? "inkMuted" : "ink"}>
                        {h.title}
                      </AppText>
                      <AppText variant="small" tone="inkMuted">
                        {[
                          h.streak === 0 ? "No streak yet" : `${h.streak}-day streak`,
                          daysText(h),
                          asOf === today && !h.dueToday && !archived ? "Not planned today" : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </AppText>
                    </View>
                    <IconButton
                      icon={MoreHorizontal}
                      label={`More for '${h.title}'`}
                      onPress={() => setMenuFor(h)}
                    />
                  </View>
                  {archived ? null : (
                    <View accessibilityLabel={`${h.title}, last 7 days`} style={styles.strip}>
                      {days.map((day) => {
                        const on = isDone(h, day);
                        return (
                          <Pressable
                            key={day}
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: on }}
                            accessibilityLabel={`${h.title}, ${formatDay(day, { weekday: true, today })}`}
                            style={styles.dayTarget}
                            onPress={() => void setDone(h, day, !on)}
                          >
                            <View
                              style={[
                                styles.day,
                                on
                                  ? { backgroundColor: colors.accent, borderColor: colors.accent }
                                  : { borderColor: colors.lineStrong },
                                day === today && styles.today,
                              ]}
                            >
                              <AppText
                                variant="eyebrow"
                                style={{ color: on ? colors.onAccent : colors.inkMuted }}
                              >
                                {(WEEKDAY_SHORT[isoWeekday(day) - 1] ?? "").slice(0, 1)}
                              </AppText>
                            </View>
                          </Pressable>
                        );
                      })}
                    </View>
                  )}
                </View>
              );
            })
          }
        </QueryRegion>
      </Card>
      <MenuSheet
        open={menuFor !== null}
        title={menuFor?.title ?? ""}
        onClose={() => setMenuFor(null)}
        actions={
          menuFor
            ? [
                {
                  label: "Edit",
                  onPress: () => setForm({ habit: menuFor }),
                  disabledReason: online ? undefined : NEEDS_CONNECTION,
                },
                {
                  label: menuFor.archivedAt ? "Restore" : "Archive",
                  disabledReason: online ? undefined : NEEDS_CONNECTION,
                  onPress: () => {
                    const h = menuFor;
                    changes.update.mutate(
                      { id: h.id, body: { archived: !h.archivedAt } },
                      {
                        onSuccess: () =>
                          toast(h.archivedAt ? `Restored '${h.title}'` : `Archived '${h.title}'`),
                        onError: failed,
                      },
                    );
                  },
                },
                {
                  label: "Delete",
                  destructive: true,
                  disabledReason: online ? undefined : NEEDS_CONNECTION,
                  onPress: () => confirmDelete(menuFor),
                },
              ]
            : []
        }
      />
      <HabitSheet
        // The habit as it is now, so an update reaches the open form.
        target={form && { habit: habits.data?.find((h) => h.id === form.habit?.id) ?? form.habit }}
        onClose={() => setForm(null)}
      />
    </>
  );
}

function HabitSheet({
  target,
  onClose,
}: {
  target: { habit: Habit | null } | null;
  onClose: () => void;
}) {
  const pillars = usePillarOptions();
  const changes = useHabitChanges();
  const toast = useToast();
  const habit = target?.habit ?? null;
  const openKey = target ? (habit?.id ?? "new") : null;
  const edits = useEdits(formFromHabit(habit), openKey);
  const saving = useSaving(openKey);
  const { form, changed, patch, reopened } = edits;
  const [fields, setFields] = useState<Partial<Record<keyof HabitFormValues, string>>>({});
  const [error, setError] = useState<string | null>(null);
  if (reopened) {
    setFields({});
    setError(null);
  }
  const toggle = <T,>(list: T[], value: T) =>
    list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

  function save() {
    const checked = checkHabitForm(form);
    if (!checked.ok) return setFields(checked.fields);
    setFields({});
    setError(null);
    // Only what was changed, so a newer edit to another field stays.
    const keys = changed.map((key) => (key === "time" ? "timeMin" : key));
    saving.run<unknown>(
      () =>
        habit
          ? changes.edit.mutateAsync({ from: habit, body: pick(checked.body, keys) })
          : changes.create.mutateAsync(checked.body),
      {
        saved: (outcome) => {
          // The form stays open and asks which version to keep.
          if (outcome === "clash") return;
          toast(habit ? "Saved" : "Habit added");
          onClose();
        },
        failed: (err) =>
          setError(err instanceof ApiError ? err.message : "Couldn't save. Try again."),
      },
    );
  }

  return (
    <Sheet
      open={target !== null}
      title={habit ? "Edit habit" : "New habit"}
      onClose={() => void closeIfAllowed(changed.length > 0, onClose)}
      busy={saving.pending}
      footer={
        <>
          <ChooseFirst edits={edits} />
          <Button
            label={habit ? "Save changes" : "Add habit"}
            fill
            disabled={habit !== null && (changed.length === 0 || edits.changedElsewhere.length > 0)}
            loading={saving.pending}
            onPress={save}
          />
        </>
      }
    >
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <EditClashes
        edits={edits}
        about={form.title}
        words={{
          title: "title",
          description: "description",
          pillarId: ["pillar", (id) => pillars.data?.find((p) => p.id === id)?.name ?? ""],
          daysOfWeek: ["days", (days) => weekdaysLabel(days) || "every day"],
          time: "time of day",
          workModes: [
            "work modes",
            (modes) => modes.map((m) => WORK_MODE_LABELS[m]).join(", ") || "all",
          ],
          ritualType: [
            "ritual",
            (ritual) => (ritual ? (ritual === "MORNING" ? "morning" : "evening") : "not a ritual"),
          ],
        }}
      />
      <Field
        label="Title"
        value={form.title}
        maxLength={200}
        error={fields.title}
        onChangeText={(title) => patch({ title })}
      />
      <Field
        label="Description (optional)"
        value={form.description}
        maxLength={500}
        multiline
        error={fields.description}
        onChangeText={(description) => patch({ description })}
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
      <View style={styles.group}>
        <AppText variant="small" strong>
          Days of the week (none = every day)
        </AppText>
        <View style={styles.chips}>
          {WEEKDAY_SHORT.map((label, i) => (
            <FilterChip
              key={label}
              label={label}
              selected={form.daysOfWeek.includes(i + 1)}
              onPress={() => patch({ daysOfWeek: toggle(form.daysOfWeek, i + 1) })}
            />
          ))}
        </View>
      </View>
      <Field
        label="Time of day (optional)"
        hint="Like 7:30 or 19:00"
        value={form.time}
        keyboardType="numbers-and-punctuation"
        maxLength={5}
        error={fields.time}
        onChangeText={(time) => patch({ time })}
      />
      <View style={styles.group}>
        <AppText variant="small" strong>
          Work modes (none = all)
        </AppText>
        <View style={styles.chips}>
          {WORK_MODES.map((mode) => (
            <FilterChip
              key={mode}
              label={WORK_MODE_LABELS[mode]}
              selected={form.workModes.includes(mode)}
              onPress={() => patch({ workModes: toggle(form.workModes, mode) })}
            />
          ))}
        </View>
      </View>
      <ChoiceField
        label="Ritual"
        value={form.ritualType}
        choices={[
          { value: "", label: "Not a ritual" },
          ...RITUAL_TYPES.map((r) => ({
            value: r,
            label: r === "MORNING" ? "Morning ritual" : "Evening ritual",
          })),
        ]}
        onChange={(ritualType) => patch({ ritualType })}
      />
    </Sheet>
  );
}

const DAY = 28;

const styles = StyleSheet.create({
  header: { gap: space[3] },
  habit: { gap: space[2], paddingVertical: space[3] },
  top: { flexDirection: "row", alignItems: "flex-start", gap: space[3] },
  grow: { flex: 1, gap: space[1] / 2 },
  // The seven targets share the card's full width: 48 dp tall, and as wide as fits.
  strip: { flexDirection: "row", marginHorizontal: -space[4] },
  dayTarget: { flex: 1, minHeight: size.touch, alignItems: "center", justifyContent: "center" },
  day: {
    width: DAY,
    height: DAY,
    borderWidth: size.border,
    borderRadius: radius.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  today: { borderWidth: size.focusRing },
  group: { gap: space[2] },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
});
