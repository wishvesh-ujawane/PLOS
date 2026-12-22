import { formatDay, todayIst } from "@/lib/dates";
import { router } from "expo-router";
import { X } from "lucide-react-native";
import { useEffect, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { ErrorState } from "~/components/ui/ErrorState";
import { Field } from "~/components/ui/Field";
import { IconButton } from "~/components/ui/IconButton";
import { Notice } from "~/components/ui/Notice";
import { RoundCheck } from "~/components/ui/RoundCheck";
import { Skeleton } from "~/components/ui/Skeleton";
import { useToast } from "~/components/ui/Toast";
import { FocusCard, VisionsCard } from "~/features/focus/FocusCards";
import { useDailyEntry } from "~/features/journal/hooks";
import { saveDailyEntry } from "~/features/journal/offline";
import { useMe } from "~/features/settings/hooks";
import { openLink } from "~/features/shell/links";
import { useTwoPanes } from "~/features/shell/SplitView";
import { ApiError } from "~/lib/api/client";
import { useSyncActions, useSyncStatus } from "~/lib/sync/provider";
import { space } from "~/lib/theme";
import { showOnWidget } from "~/lib/widget/refresh";
import { ApprovalsCard } from "./ApprovalsCard";
import { DayCard, KeyDatesCard, PillarsCard, ProgressCard, RankedLists } from "./BoardSections";
import { useBoard, useBoardActions } from "./hooks";
import type { Board } from "./schemas";
const SAVE_FAILED = "Couldn't save that on this phone. Try again.";

function errorText(err: unknown): string {
  return err instanceof ApiError ? err.message : "Couldn't do that. Try again.";
}

/** Until setup is finished (API §7.2 `onboardedAt`), the Board offers it, as on the web. */
function SetUpNotice() {
  const me = useMe();
  if (!me.data || me.data.user.onboardedAt) return null;
  return (
    <Notice
      action={
        <Button label="Set up" variant="secondary" onPress={() => router.push("/onboarding")} />
      }
    >
      Let&apos;s set up your board: bring in your Life-Board, profile and routine.
    </Notice>
  );
}

/**
 * The Life Board (PRD §7.1, DESIGN §14.1): one request, shown from the saved copy
 * offline. Ticking a task, the One Thing and approvals work offline; dismissing,
 * snoozing and hiding need a connection. Two columns on a tablet, in DESIGN's order
 * for each width; the tree stays the same, so turning it keeps what's being typed.
 */
export function BoardScreen({ top }: { top: ReactNode }) {
  const today = todayIst();
  const board = useBoard(today);
  const b = board.data;
  const wide = useTwoPanes();
  // The home-screen widget shows what the Board shows now (DESIGN §17.8).
  useEffect(() => {
    if (b) showOnWidget({ oneThing: b.dailyEntry?.oneThing ?? null, blocks: b.dayBlocks });
  }, [b]);

  if (!b) {
    return (
      <>
        {top}
        {board.isPending && board.fetchStatus === "paused" ? (
          <Card>
            <AppText>Connect once to load your Board.</AppText>
          </Card>
        ) : board.isPending ? (
          <Card>
            <Skeleton label="Loading your Board" rows={4} />
          </Card>
        ) : (
          <Card>
            <ErrorState
              message={`Couldn't load your Board. ${errorText(board.error)} Nothing was changed.`}
              onRetry={() => void board.refetch()}
            />
          </Card>
        )}
      </>
    );
  }
  const ranked = <RankedLists key="ranked" board={b} today={today} />;
  const progress = <ProgressCard key="progress" board={b} />;
  return (
    <>
      <BoardHeader board={b} today={today} />
      {top}
      {board.isError ? (
        <Notice
          tone="danger"
          action={<Button label="Try again" variant="ghost" onPress={() => void board.refetch()} />}
        >
          Couldn&apos;t refresh your Board. This is what it showed last.
        </Notice>
      ) : null}
      <SetUpNotice />
      {b.jobsStopped ? (
        <Notice tone="danger">
          Scheduled jobs aren&apos;t running, so reminders and the morning brief are paused.
        </Notice>
      ) : null}
      {b.backupOverdue ? (
        <Notice tone="attention">
          Your last database backup is more than 35 days old. Run the backup (see the runbook).
        </Notice>
      ) : null}
      {b.aiStatus === "FALLBACK" ? (
        <Notice>AI is paused. Showing rule-based suggestions.</Notice>
      ) : null}
      <View style={wide ? styles.columns : styles.stack}>
        <View style={wide ? styles.main : styles.stack}>
          {b.alerts.length > 0 ? <AlertsCard board={b} /> : null}
          <OneThingCard date={b.date} suggestion={b.oneThingSuggestion} />
          {wide ? [progress, ranked] : [ranked, progress]}
        </View>
        <View style={wide ? styles.side : styles.stack}>
          <DayCard board={b} isToday={b.date === today} />
          <ApprovalsCard board={b} />
          <KeyDatesCard board={b} />
        </View>
      </View>
      <PillarsCard board={b} columns={wide ? 2 : 1} />
      <View style={wide ? styles.columns : styles.stack}>
        <View style={wide ? styles.half : styles.stack}>
          <FocusCard />
        </View>
        <View style={wide ? styles.half : styles.stack}>
          <VisionsCard />
        </View>
      </View>
    </>
  );
}

function BoardHeader({ board, today }: { board: Board; today: string }) {
  return (
    <View style={styles.header}>
      <AppText variant="eyebrow" strong tone="accent">
        {formatDay(board.date, { weekday: true }).toUpperCase()}
      </AppText>
      <AppText tone="inkMuted">
        {board.focus
          ? `Day ${board.focus.dayNumber} of 90. Your focus, schedule and progress at a glance.`
          : "Your focus, schedule and progress at a glance."}
      </AppText>
      {!board.dayStarted && board.date === today ? (
        <Button label="Plan your day" variant="secondary" onPress={() => router.push("/today")} />
      ) : null}
      {board.alerts.length === 0 ? (
        <AppText variant="small" tone="accent">
          Nothing needs your attention.
        </AppText>
      ) : null}
    </View>
  );
}

function AlertsCard({ board }: { board: Board }) {
  const { online } = useSyncStatus();
  const { dismiss, act } = useBoardActions();
  const [error, setError] = useState<string | null>(null);
  return (
    <Card>
      <AppText variant="heading" strong accessibilityRole="header">
        {`Needs your attention (${board.alertCount})`}
      </AppText>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {board.alerts.map((n) => (
        <View key={n.id} style={styles.alert}>
          <Pressable
            accessibilityRole={n.linkUrl ? "link" : "text"}
            disabled={!n.linkUrl}
            style={styles.grow}
            onPress={() => {
              if (!n.linkUrl) return;
              if (online) act.mutate(n.id);
              void openLink(n.linkUrl).catch(() => setError("Couldn't open that link."));
            }}
          >
            <AppText strong>{n.title}</AppText>
            <AppText variant="small" tone="inkMuted">
              {n.body}
            </AppText>
          </Pressable>
          <IconButton
            icon={X}
            label={online ? `Dismiss '${n.title}'` : `Dismiss '${n.title}' (needs a connection)`}
            disabled={!online || (dismiss.isPending && dismiss.variables === n.id)}
            onPress={() => dismiss.mutate(n.id, { onError: (err) => setError(errorText(err)) })}
          />
        </View>
      ))}
      {board.alertCount > board.alerts.length ? (
        <AppText variant="small" tone="inkMuted">
          {`And ${board.alertCount - board.alerts.length} more, lower priority.`}
        </AppText>
      ) : null}
    </Card>
  );
}

/** The One Thing (DESIGN §8.7): set it and tick it, also offline, through the daily check-in. */
function OneThingCard({ date, suggestion }: { date: string; suggestion: string | null }) {
  const { entry, query } = useDailyEntry(date);
  const { queueChange } = useSyncActions();
  const toast = useToast();
  const [draft, setDraft] = useState("");
  const [failed, setFailed] = useState(false);
  const text = entry?.oneThing ?? null;
  const done = entry?.oneThingDone ?? false;

  async function save(fields: { oneThing?: string; oneThingDone?: boolean }, message: string) {
    setFailed(false);
    try {
      await queueChange(saveDailyEntry, {
        date,
        fields,
        expectedUpdatedAt: query.data?.updatedAt ?? null,
      });
      toast(message);
    } catch {
      setFailed(true);
    }
  }

  return (
    <Card>
      <AppText variant="eyebrow" strong tone="accent">
        ONE THING
      </AppText>
      {failed ? <Notice tone="danger">{SAVE_FAILED}</Notice> : null}
      {text ? (
        <View style={styles.oneThing}>
          <RoundCheck
            checked={done}
            label={done ? "Mark the One Thing not done" : "Mark the One Thing done"}
            onChange={(oneThingDone) =>
              void save({ oneThingDone }, oneThingDone ? "One Thing done" : "Marked not done")
            }
          />
          <AppText variant="title" strong style={[styles.grow, done ? styles.struck : null]}>
            {text}
          </AppText>
        </View>
      ) : (
        <>
          <Field
            label="What's the one thing that matters most today?"
            value={draft}
            maxLength={500}
            placeholder={suggestion ?? undefined}
            onChangeText={setDraft}
          />
          <View style={styles.row}>
            <Button
              label="Set One Thing"
              disabled={!draft.trim()}
              onPress={() => void save({ oneThing: draft.trim() }, "One Thing set")}
            />
            {suggestion ? (
              <Button
                label="Use the suggestion"
                variant="ghost"
                onPress={() => void save({ oneThing: suggestion }, "One Thing set")}
              />
            ) : null}
          </View>
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[5] },
  columns: { flexDirection: "row", alignItems: "flex-start", gap: space[4] },
  main: { flex: 3, gap: space[4] },
  side: { flex: 2, gap: space[4] },
  half: { flex: 1 },
  header: { gap: space[2] },
  alert: { flexDirection: "row", alignItems: "flex-start", gap: space[2] },
  grow: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: space[2] },
  oneThing: { flexDirection: "row", alignItems: "center", gap: space[3] },
  struck: { textDecorationLine: "line-through" },
});
