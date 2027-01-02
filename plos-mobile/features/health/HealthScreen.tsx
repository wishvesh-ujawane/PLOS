import { formatDay, formatMinutes, todayIst } from "@/lib/dates";
import {
  HEALTH_METRICS,
  METRIC_LABELS,
  METRIC_UNITS,
  WELLNESS_DISCLAIMER,
  type HealthMetric,
} from "@/lib/health";
import { router } from "expo-router";
import { ChevronRight, Clock } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { StatusChip } from "~/components/ui/Chip";
import { DayNavigator, ScaleChoice } from "~/components/ui/DayNavigator";
import { ErrorState } from "~/components/ui/ErrorState";
import { Field } from "~/components/ui/Field";
import { ListRow } from "~/components/ui/ListRow";
import { Notice } from "~/components/ui/Notice";
import { SegmentedControl } from "~/components/ui/SegmentedControl";
import { Skeleton } from "~/components/ui/Skeleton";
import { useToast } from "~/components/ui/Toast";
import { useEdits } from "~/features/shared/use-edits";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { ApiError } from "~/lib/api/client";
import { useSyncActions, useSyncStatus } from "~/lib/sync/provider";
import { size, space, useTheme } from "~/lib/theme";
import {
  checkInChanges,
  formFromCheckIn,
  NUMBER_FIELDS,
  sleepLine,
  storedCheckIn,
  type CheckInForm,
} from "./check-in";
import { CheckupSheet, MedicineSheet } from "./HealthSheets";
import {
  useCheckIn,
  useCheckups,
  useDoses,
  useHealthChanges,
  useMedications,
  useTrend,
} from "./hooks";
import { recordDose, saveCheckIn, type CheckIn, type Checkup, type Medication } from "./schemas";

const NEEDS_CONNECTION = "Needs a connection";

/** Health (PRD FR-HLT-*, DESIGN §14.x): check-in, today's doses, trends, medicines, checkups. */
export function HealthScreen() {
  const today = todayIst();
  const [date, setDate] = useState(today);
  return (
    <>
      <AppText variant="small" tone="inkMuted">
        {WELLNESS_DISCLAIMER}
      </AppText>
      <DayNavigator date={date} today={today} max={today} onChange={setDate} />
      <CheckInCard key={date} date={date} />
      <DosesCard date={date} />
      <TrendsCard />
      <MedicinesCard today={today} />
      <CheckupsCard today={today} />
    </>
  );
}

/**
 * The day's check-in. It opens blank when the day can't be loaded, and stays
 * open when it is loaded later, so nothing typed is lost.
 */
function CheckInCard({ date }: { date: string }) {
  const { query, checkIn, waiting } = useCheckIn(date);
  const unavailable = query.data === undefined && (query.isError || query.fetchStatus === "paused");
  const [blank, setBlank] = useState(false);
  if (unavailable && !blank) setBlank(true);
  return (
    <Card>
      <AppText variant="heading" strong accessibilityRole="header">
        Check-in
      </AppText>
      {query.isError && query.data === undefined ? (
        <ErrorState
          message="Couldn't load this check-in. Nothing was changed."
          onRetry={() => void query.refetch()}
        />
      ) : null}
      {checkIn || blank ? (
        <CheckInFields
          date={date}
          checkIn={checkIn}
          loaded={query.data !== undefined}
          waiting={waiting}
        />
      ) : (
        <Skeleton label="Loading the check-in" rows={4} />
      )}
    </Card>
  );
}

function CheckInFields({
  date,
  checkIn,
  loaded,
  waiting,
}: {
  date: string;
  checkIn: CheckIn | null;
  /** Whether the server's copy of this day has been on this phone. */
  loaded: boolean;
  waiting: boolean;
}) {
  const { queueChange } = useSyncActions();
  const toast = useToast();
  const { form, changed, patch, saved } = useEdits(formFromCheckIn(checkIn), date);
  const [errors, setErrors] = useState<Partial<Record<keyof CheckInForm, string>>>({});
  const [failed, setFailed] = useState(false);

  async function save() {
    const checked = checkInChanges(form, changed);
    if (!checked.ok) return setErrors(checked.errors);
    setErrors({});
    setFailed(false);
    try {
      await queueChange(saveCheckIn, { date, fields: checked.fields });
      saved(form, storedCheckIn(form));
      toast("Check-in saved");
    } catch {
      setFailed(true);
    }
  }

  return (
    <View style={styles.form}>
      {loaded ? null : (
        <Notice>
          Showing a blank form: this day hasn&apos;t been loaded on this phone. Only what you enter
          is saved.
        </Notice>
      )}
      {waiting ? <Notice>This check-in is waiting to sync.</Notice> : null}
      {failed ? (
        <Notice tone="danger">Couldn&apos;t save that on this phone. Try again.</Notice>
      ) : null}
      <SleepLine hours={checkIn?.sleepHours} />
      {NUMBER_FIELDS.map((f) => (
        <Field
          key={f.key}
          label={`${f.label} (optional)`}
          value={form[f.key]}
          keyboardType={f.pad}
          maxLength={7}
          error={errors[f.key]}
          onChangeText={(v) => patch({ [f.key]: v })}
        />
      ))}
      <Field
        label="Workout type (optional)"
        value={form.workoutType}
        maxLength={40}
        error={errors.workoutType}
        onChangeText={(workoutType) => patch({ workoutType })}
      />
      <ScaleChoice label="Mood" value={form.mood} onChange={(mood) => patch({ mood })} />
      <ScaleChoice label="Energy" value={form.energy} onChange={(energy) => patch({ energy })} />
      <Button
        label="Save check-in"
        disabled={changed.length === 0}
        accessibilityHint={changed.length === 0 ? "Change something first" : undefined}
        onPress={() => void save()}
      />
    </View>
  );
}
/** Sleep is asked in Plan your day; the card only says what was logged and leads there. */
function SleepLine({ hours }: { hours: number | null | undefined }) {
  const { colors } = useTheme();
  const line = sleepLine(hours);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={line}
      accessibilityHint="Opens Plan your day"
      android_ripple={{ color: colors.surfaceSunken }}
      style={styles.sleep}
      onPress={() => router.push("/today")}
    >
      <AppText style={styles.grow}>{line}</AppText>
      <ChevronRight size={size.iconLg} color={colors.inkMuted} />
    </Pressable>
  );
}

function DosesCard({ date }: { date: string }) {
  const { colors } = useTheme();
  const { query, doses } = useDoses(date);
  const { queueChange } = useSyncActions();
  const [error, setError] = useState<string | null>(null);
  const record = (
    medicationId: string,
    name: string,
    scheduledFor: string,
    status: "TAKEN" | "SKIPPED",
  ) =>
    queueChange(recordDose, { medicationId, name, scheduledFor, status }).catch(() =>
      setError("Couldn't save that on this phone. Try again."),
    );
  return (
    <Card>
      <AppText variant="heading" strong accessibilityRole="header">
        Medicines today
      </AppText>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <QueryRegion
        query={{ ...query, data: query.data ? doses : undefined }}
        what="today's doses"
        isEmpty={(list) => list.length === 0}
        empty={<AppText tone="inkMuted">No doses scheduled for this day.</AppText>}
      >
        {(list) =>
          list.map((d, index) => (
            <View
              key={`${d.medicationId}-${d.scheduledFor}`}
              style={[
                styles.dose,
                index > 0 && { borderTopWidth: size.border, borderTopColor: colors.line },
              ]}
            >
              <View style={styles.grow}>
                <AppText strong>{`${formatMinutes(d.timeMin)} · ${d.name}`}</AppText>
                <AppText variant="small" tone="inkMuted">
                  {d.dose}
                </AppText>
              </View>
              {d.waiting ? (
                <View accessible accessibilityLabel="Waiting to sync">
                  <Clock size={size.icon} color={colors.inkMuted} />
                </View>
              ) : null}
              {d.status ? (
                <StatusChip
                  label={
                    d.status === "TAKEN" ? "Taken" : d.status === "SKIPPED" ? "Skipped" : "Missed"
                  }
                  tone={
                    d.status === "TAKEN"
                      ? "accent"
                      : d.status === "MISSED"
                        ? "attention"
                        : "neutral"
                  }
                />
              ) : null}
              {d.status !== "TAKEN" ? (
                <Button
                  label="Taken"
                  accessibilityLabel={`Taken: ${d.name}, ${formatMinutes(d.timeMin)}`}
                  variant="secondary"
                  onPress={() => void record(d.medicationId, d.name, d.scheduledFor, "TAKEN")}
                />
              ) : null}
              {d.status === null ? (
                <Button
                  label="Skip"
                  accessibilityLabel={`Skip: ${d.name}, ${formatMinutes(d.timeMin)}`}
                  variant="ghost"
                  onPress={() => void record(d.medicationId, d.name, d.scheduledFor, "SKIPPED")}
                />
              ) : null}
            </View>
          ))
        }
      </QueryRegion>
    </Card>
  );
}

/** Trends (DESIGN §8.11): on a phone, the average and the values as a table. */
function TrendsCard() {
  const [metric, setMetric] = useState<HealthMetric>("SLEEP_HOURS");
  const [days, setDays] = useState<"7" | "30">("7");
  const trend = useTrend(metric, days === "7" ? 7 : 30);
  return (
    <Card>
      <AppText variant="heading" strong accessibilityRole="header">
        Trends
      </AppText>
      <SegmentedControl
        label="Period"
        value={days}
        options={[
          { value: "7", label: "7 days" },
          { value: "30", label: "30 days" },
        ]}
        onChange={setDays}
      />
      <View style={styles.chips}>
        {HEALTH_METRICS.map((m) => (
          <Button
            key={m}
            label={METRIC_LABELS[m]}
            accessibilityState={{ selected: m === metric }}
            variant={m === metric ? "secondary" : "ghost"}
            onPress={() => setMetric(m)}
          />
        ))}
      </View>
      <QueryRegion
        query={trend}
        what="this trend"
        isEmpty={(t) => t.points.length === 0}
        empty={<AppText tone="inkMuted">Nothing logged in this period.</AppText>}
      >
        {(t) => (
          <View accessibilityLabel={`${METRIC_LABELS[metric]} for the last ${days} days`}>
            <AppText strong>
              {t.average === null
                ? "No average yet"
                : `Average ${t.average.toFixed(1)} ${METRIC_UNITS[metric]}`}
              {t.streak !== undefined ? ` · ${t.streak}-day streak` : ""}
            </AppText>
            {[...t.points].reverse().map((p) => (
              <View key={p.date} style={styles.tableRow}>
                <AppText variant="small" tone="inkMuted">
                  {formatDay(p.date)}
                </AppText>
                <AppText
                  variant="small"
                  style={styles.number}
                >{`${p.value} ${METRIC_UNITS[metric]}`}</AppText>
              </View>
            ))}
          </View>
        )}
      </QueryRegion>
    </Card>
  );
}

function MedicinesCard({ today }: { today: string }) {
  const meds = useMedications();
  const { online } = useSyncStatus();
  const [editing, setEditing] = useState<{ medication: Medication | null } | null>(null);
  return (
    <Card>
      <AppText variant="heading" strong accessibilityRole="header">
        Medicines
      </AppText>
      <QueryRegion
        query={meds}
        what="your medicines"
        isEmpty={(l) => l.length === 0}
        empty={<AppText tone="inkMuted">No medicines added.</AppText>}
      >
        {(list) =>
          list.map((m, index) => (
            <ListRow
              key={m.id}
              first={index === 0}
              title={m.name}
              secondary={[
                m.dose,
                m.timesMin.map(formatMinutes).join(", "),
                m.active ? null : "Inactive",
              ]
                .filter(Boolean)
                .join(" · ")}
              accessibilityHint={online ? "Edit" : NEEDS_CONNECTION}
              onPress={online ? () => setEditing({ medication: m }) : undefined}
            />
          ))
        }
      </QueryRegion>
      <Button
        label="Add a medicine"
        variant="secondary"
        disabled={!online}
        accessibilityHint={online ? undefined : NEEDS_CONNECTION}
        onPress={() => setEditing({ medication: null })}
      />
      <MedicineSheet
        // The saved medicine as it is now, so an update reaches the open form.
        target={
          editing && {
            medication:
              meds.data?.find((m) => m.id === editing.medication?.id) ?? editing.medication,
          }
        }
        today={today}
        onClose={() => setEditing(null)}
      />
    </Card>
  );
}

function CheckupsCard({ today }: { today: string }) {
  const checkups = useCheckups();
  const changes = useHealthChanges();
  const { online } = useSyncStatus();
  const toast = useToast();
  const [editing, setEditing] = useState<{ checkup: Checkup | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <Card>
      <AppText variant="heading" strong accessibilityRole="header">
        Checkups
      </AppText>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <QueryRegion
        query={checkups}
        what="your checkups"
        isEmpty={(l) => l.length === 0}
        empty={<AppText tone="inkMuted">No checkups added.</AppText>}
      >
        {(list) =>
          list.map((c, index) => (
            <View key={c.id}>
              <ListRow
                first={index === 0}
                title={c.type}
                secondary={[
                  c.nextDueOn ? `Due ${formatDay(c.nextDueOn, { today })}` : "No due date",
                  c.lastDoneOn ? `Last ${formatDay(c.lastDoneOn, { today })}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                accessibilityHint={online ? "Edit" : NEEDS_CONNECTION}
                onPress={online ? () => setEditing({ checkup: c }) : undefined}
                trailing={
                  <Button
                    label="Done"
                    accessibilityLabel={`Done: ${c.type}`}
                    variant="ghost"
                    disabled={!online}
                    accessibilityHint={online ? "Marks it done today" : NEEDS_CONNECTION}
                    onPress={() =>
                      changes.checkupDone.mutate(
                        { id: c.id, doneOn: today },
                        {
                          onSuccess: () => toast(`${c.type} done`),
                          onError: (err) =>
                            setError(
                              err instanceof ApiError ? err.message : "Couldn't save. Try again.",
                            ),
                        },
                      )
                    }
                  />
                }
              />
            </View>
          ))
        }
      </QueryRegion>
      <Button
        label="Add a checkup"
        variant="secondary"
        disabled={!online}
        accessibilityHint={online ? undefined : NEEDS_CONNECTION}
        onPress={() => setEditing({ checkup: null })}
      />
      <CheckupSheet
        target={
          editing && {
            checkup: checkups.data?.find((c) => c.id === editing.checkup?.id) ?? editing.checkup,
          }
        }
        today={today}
        onClose={() => setEditing(null)}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[3] },
  sleep: { minHeight: size.touch, flexDirection: "row", alignItems: "center", gap: space[3] },
  dose: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: space[2],
    paddingVertical: space[2],
  },
  grow: { flex: 1 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[1] },
  tableRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: size.touch - space[3],
    alignItems: "center",
  },
  number: { fontVariant: ["tabular-nums"] },
});
