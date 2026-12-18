import { formatDay, formatMinutes, todayIst } from "@/lib/dates";
import {
  HEALTH_METRICS,
  METRIC_LABELS,
  METRIC_UNITS,
  WELLNESS_DISCLAIMER,
  type HealthMetric,
} from "@/lib/health";
import { checkInSchema as checkInInput } from "@/lib/validations/health";
import { Clock } from "lucide-react-native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { StatusChip } from "~/components/ui/Chip";
import { DayNavigator, ScaleChoice } from "~/components/ui/DayNavigator";
import { Field } from "~/components/ui/Field";
import { ListRow } from "~/components/ui/ListRow";
import { Notice } from "~/components/ui/Notice";
import { SegmentedControl } from "~/components/ui/SegmentedControl";
import { useToast } from "~/components/ui/Toast";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { ApiError } from "~/lib/api/client";
import { useSyncActions, useSyncStatus } from "~/lib/sync/provider";
import { size, space, useTheme } from "~/lib/theme";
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
const NUMBER_FIELDS = [
  { key: "sleepHours", label: "Sleep (hours)", pad: "decimal-pad" },
  { key: "steps", label: "Steps", pad: "number-pad" },
  { key: "workoutMin", label: "Workout (minutes)", pad: "number-pad" },
  { key: "weightKg", label: "Weight (kg)", pad: "decimal-pad" },
  { key: "waterL", label: "Water (litres)", pad: "decimal-pad" },
] as const;
type NumberKey = (typeof NUMBER_FIELDS)[number]["key"];

/** Health (PRD FR-HLT-*, DESIGN §14.x): check-in, today's doses, trends, medicines, checkups. */
export function HealthScreen() {
  const today = todayIst();
  const [date, setDate] = useState(today);
  const check = useCheckIn(date);
  return (
    <>
      <AppText variant="small" tone="inkMuted">
        {WELLNESS_DISCLAIMER}
      </AppText>
      <DayNavigator date={date} today={today} max={today} onChange={setDate} />
      <Card>
        <AppText variant="heading" strong accessibilityRole="header">
          Check-in
        </AppText>
        {check.checkIn ? (
          <CheckInForm key={date} date={date} checkIn={check.checkIn} waiting={check.waiting} />
        ) : check.query.isPending && check.query.fetchStatus === "paused" ? (
          <CheckInForm key={`${date}-new`} date={date} checkIn={null} waiting={false} />
        ) : (
          <AppText tone="inkMuted">Loading the check-in…</AppText>
        )}
      </Card>
      <DosesCard date={date} />
      <TrendsCard />
      <MedicinesCard today={today} />
      <CheckupsCard today={today} />
    </>
  );
}

function CheckInForm({
  date,
  checkIn,
  waiting,
}: {
  date: string;
  checkIn: CheckIn | null;
  waiting: boolean;
}) {
  const { queueChange } = useSyncActions();
  const toast = useToast();
  const [values, setValues] = useState<Record<NumberKey, string>>(() => ({
    sleepHours: checkIn?.sleepHours?.toString() ?? "",
    steps: checkIn?.steps?.toString() ?? "",
    workoutMin: checkIn?.workoutMin?.toString() ?? "",
    weightKg: checkIn?.weightKg?.toString() ?? "",
    waterL: checkIn?.waterL?.toString() ?? "",
  }));
  const [workoutType, setWorkoutType] = useState(checkIn?.workoutType ?? "");
  const [mood, setMood] = useState<number | null>(checkIn?.mood ?? null);
  const [energy, setEnergy] = useState<number | null>(checkIn?.energy ?? null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);

  async function save() {
    const numbers: Record<string, number | null> = {};
    for (const f of NUMBER_FIELDS) {
      const raw = values[f.key].trim().replace(",", ".");
      numbers[f.key] = raw ? Number(raw) : null;
      if (raw && Number.isNaN(numbers[f.key])) return setFields({ [f.key]: "Use a number." });
    }
    const parsed = checkInInput.safeParse({ ...numbers, workoutType, mood, energy });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) next[String(issue.path[0])] ??= issue.message;
      return setFields(next);
    }
    setFields({});
    setFailed(false);
    try {
      await queueChange(saveCheckIn, { date, fields: parsed.data });
      toast("Check-in saved");
    } catch {
      setFailed(true);
    }
  }

  return (
    <View style={styles.form}>
      {waiting ? <Notice>This check-in is waiting to sync.</Notice> : null}
      {failed ? (
        <Notice tone="danger">Couldn&apos;t save that on this phone. Try again.</Notice>
      ) : null}
      {NUMBER_FIELDS.map((f) => (
        <Field
          key={f.key}
          label={`${f.label} (optional)`}
          value={values[f.key]}
          keyboardType={f.pad}
          maxLength={7}
          error={fields[f.key]}
          onChangeText={(v) => setValues((cur) => ({ ...cur, [f.key]: v }))}
        />
      ))}
      <Field
        label="Workout type (optional)"
        value={workoutType}
        maxLength={40}
        error={fields.workoutType}
        onChangeText={setWorkoutType}
      />
      <ScaleChoice label="Mood" value={mood} onChange={setMood} />
      <ScaleChoice label="Energy" value={energy} onChange={setEnergy} />
      <Button label="Save check-in" onPress={() => void save()} />
    </View>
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
                  variant="secondary"
                  onPress={() => void record(d.medicationId, d.name, d.scheduledFor, "TAKEN")}
                />
              ) : null}
              {d.status === null ? (
                <Button
                  label="Skip"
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
      <MedicineSheet target={editing} today={today} onClose={() => setEditing(null)} />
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
      <CheckupSheet target={editing} today={today} onClose={() => setEditing(null)} />
    </Card>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[3] },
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
