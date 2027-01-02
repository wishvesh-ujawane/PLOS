import { formatDay, formatMinutes, istMinutes, todayIst } from "@/lib/dates";
import type { Task } from "@/features/tasks/use-tasks";
import { WORK_MODES, type WorkMode } from "@/lib/planning";
import { router } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { StatusChip } from "~/components/ui/Chip";
import { Field } from "~/components/ui/Field";
import { Notice } from "~/components/ui/Notice";
import { RoundCheck } from "~/components/ui/RoundCheck";
import { SegmentedControl } from "~/components/ui/SegmentedControl";
import { Skeleton } from "~/components/ui/Skeleton";
import { useCheckIn } from "~/features/health/hooks";
import { saveCheckIn } from "~/features/health/schemas";
import { ApiError } from "~/lib/api/client";
import { useSyncActions, useSyncStatus } from "~/lib/sync/provider";
import { space } from "~/lib/theme";
import { sleepAnswer } from "./sleep";
import { useStart, useStartChanges, type StartData } from "./start";
import { MODE_LABELS, type Proposal } from "./schemas";

const STEPS = ["Day type", "One Thing", "Today's tasks", "Your day"] as const;
const PRESELECT = 5;
const MODE_NAMES: Record<WorkMode, string> = {
  WFH: "work-from-home",
  WFO: "office",
  SATURDAY: "Saturday",
  SUNDAY: "Sunday",
};

function greeting(minutes: number): string {
  if (minutes < 12 * 60) return "Good morning";
  if (minutes < 17 * 60) return "Good afternoon";
  return "Good evening";
}

function errorText(err: unknown): string {
  return err instanceof ApiError
    ? err.message
    : "Couldn't save. Check your connection and try again.";
}

/** "Plan your day" (PRD FR-PLN-10, DESIGN §14.4b): the morning brief, then four steps. */
export function PlanYourDay() {
  const date = todayIst();
  const start = useStart(date);
  const { online } = useSyncStatus();
  // Once the steps are open they stay through a lost connection or a failed
  // refresh, with everything filled in.
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  if (online && start.data && openedFor !== date) setOpenedFor(date);
  if (openedFor === date && start.data) {
    return <Steps key={date} date={date} data={start.data} online={online} />;
  }

  if (!online) {
    return (
      <Notice
        action={
          <Button
            label="Go to the Board"
            variant="ghost"
            onPress={() => router.replace("/board")}
          />
        }
      >
        Planning your day needs a connection. Your Board works offline.
      </Notice>
    );
  }
  if (start.isError) {
    return (
      <Notice
        tone="danger"
        action={<Button label="Try again" variant="ghost" onPress={() => void start.refetch()} />}
      >
        {`Couldn't load your day. Nothing was changed. ${errorText(start.error)}`}
      </Notice>
    );
  }
  return <Skeleton label="Getting your day ready" rows={4} />;
}

function Steps({ date, data, online }: { date: string; data: StartData; online: boolean }) {
  const changes = useStartChanges(date);
  const [step, setStep] = useState(0);
  const [mode, setMode] = useState<WorkMode>(data.workMode);
  const [modeNote, setModeNote] = useState<string | null>(null);
  const [oneThing, setOneThing] = useState(data.oneThing ?? data.oneThingSuggestion ?? "");
  const [added, setAdded] = useState<Task[]>([]);
  const [picked, setPicked] = useState<ReadonlySet<string>>(
    () => new Set(data.candidates.slice(0, PRESELECT).map((t) => t.id)),
  );
  const [minutes, setMinutes] = useState<Record<string, string>>({});
  const [quick, setQuick] = useState("");
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const { queueChange } = useSyncActions();
  const { checkIn } = useCheckIn(date);
  /** Last night's sleep as typed; null until touched. */
  const [sleep, setSleep] = useState<string | null>(null);
  // What was saved here, until the day is read again.
  const [sentSleep, setSentSleep] = useState<{ hours: number | null } | null>(null);
  const [sleepError, setSleepError] = useState<string | null>(null);
  const [savingSleep, setSavingSleep] = useState(false);
  const savedSleep = sentSleep ? sentSleep.hours : (checkIn?.sleepHours ?? null);
  const tasks = [...data.candidates, ...added];
  const busy = savingSleep || changes.place.isPending || changes.finish.isPending;
  const b = data.brief;

  const toggle = (set: ReadonlySet<string>, id: string, on: boolean) => {
    const next = new Set(set);
    if (on) next.add(id);
    else next.delete(id);
    return next;
  };

  function changeMode(next: WorkMode) {
    if (!online) return setModeNote("Changing the day type needs a connection.");
    setModeNote(null);
    changes.workMode.mutate(next, {
      onSuccess: () => setMode(next),
      onError: (err) =>
        setModeNote(
          err instanceof ApiError && err.status === 409
            ? "You've already changed today's plan, so its type stays as it is. You can reset the day in Planning."
            : errorText(err),
        ),
    });
  }

  function addTask() {
    const title = quick.trim();
    if (!title) return;
    setError(null);
    changes.addTask.mutate(
      { title },
      {
        onSuccess: (task) => {
          // A task added here starts unticked (DESIGN §14.4b).
          setAdded((prev) => [...prev, task]);
          setQuick("");
        },
        onError: (err) => setError(errorText(err)),
      },
    );
  }

  function place() {
    const list = tasks.filter((t) => picked.has(t.id));
    for (const t of list) {
      const typed = minutes[t.id]?.trim();
      if (typed && !/^\d+$/.test(typed)) return setError(`Use whole minutes for '${t.title}'.`);
    }
    setError(null);
    changes.place.mutate(
      list.map((task) => ({
        task,
        minutes: minutes[task.id]?.trim() ? Number(minutes[task.id]) : null,
      })),
      {
        onSuccess: (p) => {
          setProposal(p);
          setSelected(new Set(p.changes.map((c) => c.changeId)));
          setStep(3);
        },
        onError: (err) => setError(errorText(err)),
      },
    );
  }

  /** Saves last night's sleep if it was changed here. `false`: not saved, and why is shown. */
  async function saveSleep(): Promise<boolean> {
    const answer = sleepAnswer(sleep, savedSleep);
    if (!answer.ok) {
      setSleepError(answer.error);
      return false;
    }
    setSleepError(null);
    if (answer.hours !== undefined) {
      setSavingSleep(true);
      try {
        await queueChange(saveCheckIn, { date, fields: { sleepHours: answer.hours } });
        setSentSleep({ hours: answer.hours });
      } catch {
        setSleepError("Couldn't save that on this phone. Try again.");
        return false;
      } finally {
        setSavingSleep(false);
      }
    }
    setSleep(null);
    return true;
  }

  async function finish(skip: boolean) {
    if (!(await saveSleep())) return;
    setError(null);
    changes.finish.mutate(
      { skip, oneThing, proposalId: proposal?.proposalId ?? null, changeIds: [...selected] },
      { onSuccess: () => router.replace("/board"), onError: (err) => setError(errorText(err)) },
    );
  }

  async function onContinue() {
    if (step === 0 && !(await saveSleep())) return;
    if (step === 2) return place();
    if (step === 3) return void finish(false);
    setStep((s) => s + 1);
  }

  const hint = online ? undefined : "Needs a connection";
  return (
    <>
      {online ? null : (
        <Notice>
          You&apos;re offline. What you&apos;ve filled in stays here; go on when you&apos;re
          connected.
        </Notice>
      )}
      <Card>
        <AppText variant="small" tone="inkMuted">
          {formatDay(date, { weekday: true })}
        </AppText>
        <AppText variant="subheading" strong accessibilityRole="header">
          {`${greeting(istMinutes())}${b.firstName ? `, ${b.firstName}` : ""}. It's a ${MODE_NAMES[mode]} day.`}
        </AppText>
        {/* AI-written summary: plain text only, never markup. */}
        {b.summary ? <AppText>{b.summary}</AppText> : null}
        <View style={styles.chips}>
          {b.firstFixed ? (
            <StatusChip
              label={`First fixed: ${b.firstFixed.title} at ${formatMinutes(b.firstFixed.startMin)}`}
            />
          ) : null}
          <StatusChip
            label={`${b.overdueCount} overdue ${b.overdueCount === 1 ? "task" : "tasks"}`}
            tone={b.overdueCount > 0 ? "attention" : "neutral"}
          />
          <StatusChip label={`${b.habitsDue} ${b.habitsDue === 1 ? "habit" : "habits"} due`} />
          {b.keyDatesToday.map((k) => (
            <StatusChip key={k} label={`Today: ${k}`} tone="accent" />
          ))}
        </View>
        {b.nudges.map((n) => (
          <AppText key={n.id} variant="small">{`• ${n.title}`}</AppText>
        ))}
      </Card>
      {data.started ? (
        <Notice tone="success">
          {data.skipped
            ? "You skipped planning today. You can plan again below."
            : "Today is already planned. You can plan again below."}
        </Notice>
      ) : (
        <Button
          label="Skip for today"
          variant="ghost"
          disabled={busy || !online}
          accessibilityHint={hint}
          onPress={() => void finish(true)}
        />
      )}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Card>
        <AppText variant="small" tone="inkMuted">{`Step ${step + 1} of ${STEPS.length}`}</AppText>
        <AppText variant="heading" strong accessibilityRole="header">
          {STEPS[step]}
        </AppText>
        {step === 0 ? (
          <>
            <SegmentedControl
              label="Day type"
              value={mode}
              options={WORK_MODES.map((m) => ({ value: m, label: MODE_LABELS[m] }))}
              onChange={changeMode}
            />
            {modeNote ? <Notice tone="attention">{modeNote}</Notice> : null}
            <Field
              label="How long did you sleep last night? (optional)"
              accessibilityLabel="How long did you sleep last night? In hours, optional"
              unit="hrs"
              value={sleep ?? savedSleep?.toString() ?? ""}
              error={sleepError ?? undefined}
              keyboardType="decimal-pad"
              maxLength={5}
              onChangeText={(v) => {
                setSleep(v);
                setSleepError(null);
              }}
            />
          </>
        ) : null}
        {step === 1 ? (
          <Field
            label="The one thing that matters most today"
            hint={data.oneThingSuggestion ? `Suggestion: ${data.oneThingSuggestion}` : undefined}
            value={oneThing}
            maxLength={500}
            onChangeText={setOneThing}
          />
        ) : null}
        {step === 2 ? (
          <>
            {tasks.length === 0 ? (
              <AppText tone="inkMuted">No open tasks for today. Add one below.</AppText>
            ) : null}
            {tasks.map((t) => (
              <View key={t.id} style={styles.task}>
                <RoundCheck
                  checked={picked.has(t.id)}
                  label={`Plan '${t.title}' today`}
                  onChange={(on) => setPicked((cur) => toggle(cur, t.id, on))}
                />
                <AppText style={styles.grow}>{t.title}</AppText>
                <View style={styles.minutes}>
                  <Field
                    label="Minutes"
                    accessibilityLabel={`Minutes for '${t.title}'`}
                    value={minutes[t.id] ?? (t.estimateMin ? String(t.estimateMin) : "")}
                    keyboardType="number-pad"
                    maxLength={3}
                    onChangeText={(v) => setMinutes((m) => ({ ...m, [t.id]: v }))}
                  />
                </View>
              </View>
            ))}
            <Field
              label="Add a task for today"
              value={quick}
              maxLength={200}
              onChangeText={setQuick}
              onSubmitEditing={online ? addTask : undefined}
            />
            <Button
              label="Add task"
              variant="secondary"
              disabled={!online}
              accessibilityHint={hint}
              loading={changes.addTask.isPending}
              onPress={addTask}
            />
          </>
        ) : null}
        {step === 3 && proposal ? (
          <>
            {proposal.changes.length === 0 ? (
              <AppText tone="inkMuted">Nothing new to place.</AppText>
            ) : null}
            {proposal.changes.map((c) => (
              <View key={c.changeId} style={styles.task}>
                <RoundCheck
                  checked={selected.has(c.changeId)}
                  label={`Include '${c.title}'`}
                  onChange={(on) => setSelected((cur) => toggle(cur, c.changeId, on))}
                />
                <View style={styles.grow}>
                  <AppText strong>{c.title}</AppText>
                  <AppText variant="small" tone="inkMuted">
                    {`${formatMinutes(c.startMin)}–${formatMinutes(c.endMin)} · ${c.reason}`}
                  </AppText>
                </View>
              </View>
            ))}
            {proposal.unplaced.length > 0 ? (
              <AppText variant="small" tone="attention">
                {`Didn't fit: ${proposal.unplaced.map((id) => tasks.find((t) => t.id === id)?.title ?? "a task").join(", ")}`}
              </AppText>
            ) : null}
          </>
        ) : null}
        <View style={styles.nav}>
          {step > 0 ? (
            <Button
              label="Back"
              variant="ghost"
              disabled={busy}
              onPress={() => setStep((s) => s - 1)}
            />
          ) : null}
          <Button
            label={step === 2 ? "Place my tasks" : step === 3 ? "Start my day" : "Continue"}
            disabled={step >= 2 && !online}
            accessibilityHint={step >= 2 ? hint : undefined}
            loading={busy}
            onPress={() => void onContinue()}
          />
        </View>
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  task: { flexDirection: "row", alignItems: "center", gap: space[3] },
  grow: { flex: 1 },
  minutes: { width: space[7] + space[6] },
  nav: { flexDirection: "row", justifyContent: "flex-end", gap: space[2] },
});
