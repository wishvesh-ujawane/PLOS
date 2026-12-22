import { addDays, formatDay, formatMinutes, istMinutes } from "@/lib/dates";
import { PILLARS } from "@/lib/pillars";
import { nowAndNext } from "@/lib/planning";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { PillarChip } from "~/components/ui/Chip";
import { MenuSheet } from "~/components/ui/MenuSheet";
import { Notice } from "~/components/ui/Notice";
import { useToast } from "~/components/ui/Toast";
import { openLink } from "~/features/shell/links";
import { completeTask } from "~/features/tasks/offline";
import { ApiError } from "~/lib/api/client";
import { useSyncActions, useSyncStatus, useWaitingChanges } from "~/lib/sync/provider";
import { pillarColour, size, space, useTheme } from "~/lib/theme";
import { ActionItem } from "./ActionItem";
import { useBoardActions } from "./hooks";
import type { Board, RankedItem } from "./schemas";
import { doneTaskIds, plural } from "./waiting";

/** The Board's sections below the One Thing (DESIGN §14.1). */
const KEY_DATE_DAYS = 14;
const SAVE_FAILED = "Couldn't save that on this phone. Try again.";

function errorText(err: unknown): string {
  return err instanceof ApiError ? err.message : "Couldn't do that. Try again.";
}

export function ProgressCard({ board }: { board: Board }) {
  const p = board.progress;
  const lines = [
    `Tasks: ${p.tasks.done} of ${p.tasks.total} done${p.overdue ? ` · ${p.overdue} overdue` : ""}`,
    `Plan: ${p.blocks.done} of ${plural(p.blocks.total, "block")} done`,
    `Habits: ${p.habits.done} of ${p.habits.due} due today${p.habits.longestStreak ? ` · longest streak ${plural(p.habits.longestStreak, "day")}` : ""}`,
  ];
  return (
    <Card>
      <AppText variant="heading" strong accessibilityRole="header">
        Today&apos;s progress
      </AppText>
      {lines.map((line) => (
        <AppText key={line}>{line}</AppText>
      ))}
    </Card>
  );
}

export function RankedLists({ board, today }: { board: Board; today: string }) {
  const waiting = useWaitingChanges();
  const { online } = useSyncStatus();
  const { queueChange } = useSyncActions();
  const { feedback } = useBoardActions();
  const toast = useToast();
  const [menuFor, setMenuFor] = useState<RankedItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const done = doneTaskIds(waiting);

  async function tick(item: RankedItem) {
    if (item.kind !== "TASK") {
      if (item.linkUrl)
        void openLink(item.linkUrl).catch(() => setError("Couldn't open that link."));
      return;
    }
    setError(null);
    try {
      await queueChange(completeTask, { id: item.refId, title: item.title });
      toast("Done");
    } catch {
      setError(SAVE_FAILED);
    }
  }

  function send(item: RankedItem, kind: "SNOOZE" | "NOT_RELEVANT", untilDate?: string) {
    feedback.mutate(
      { candidateKey: item.candidateKey, kind, ...(untilDate ? { untilDate } : {}) },
      {
        onSuccess: () =>
          toast(
            untilDate
              ? `Snoozed until ${formatDay(untilDate, { today })}`
              : "Shown less for 14 days",
          ),
        onError: (err) => setError(errorText(err)),
      },
    );
  }

  function why(item: RankedItem) {
    const lines = item.why.map(
      (w) => `${w.effect === "up" ? "↑" : w.effect === "down" ? "↓" : "·"} ${w.text}`,
    );
    Alert.alert(`Why '${item.title}'?`, [item.reason, ...lines].join("\n"));
  }

  const list = (items: RankedItem[], offset: number) =>
    items.map((item, i) => (
      <ActionItem
        key={item.candidateKey}
        item={item}
        rank={offset + i + 1}
        first={i === 0}
        done={item.kind === "TASK" && done.has(item.refId)}
        onToggle={() => void tick(item)}
        onMenu={() => setMenuFor(item)}
      />
    ));
  const needsConnection = online ? undefined : "Needs a connection";

  return (
    <>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Card>
        <AppText variant="heading" strong accessibilityRole="header">
          Do now
        </AppText>
        {board.doNow.length > 0 ? (
          <View>{list(board.doNow, 0)}</View>
        ) : (
          <AppText variant="small" tone="inkMuted">
            Nothing urgent. Pick from Today or capture an idea.
          </AppText>
        )}
      </Card>
      {board.today.length > 0 ? (
        <Card>
          <AppText variant="heading" strong accessibilityRole="header">
            Today
          </AppText>
          <View>{list(board.today, board.doNow.length)}</View>
        </Card>
      ) : null}
      <MenuSheet
        open={menuFor !== null}
        title={menuFor?.title ?? ""}
        onClose={() => setMenuFor(null)}
        actions={
          menuFor
            ? [
                { label: "Why this?", onPress: () => why(menuFor) },
                ...(menuFor.linkUrl
                  ? [
                      {
                        label: "Open",
                        onPress: () => {
                          if (menuFor.linkUrl) void openLink(menuFor.linkUrl);
                        },
                      },
                    ]
                  : []),
                {
                  label: "Snooze: Tomorrow",
                  onPress: () => send(menuFor, "SNOOZE", addDays(today, 1)),
                  disabledReason: needsConnection,
                },
                {
                  label: "Snooze: Next week",
                  onPress: () => send(menuFor, "SNOOZE", addDays(today, 7)),
                  disabledReason: needsConnection,
                },
                {
                  label: "Not relevant",
                  destructive: true,
                  onPress: () => send(menuFor, "NOT_RELEVANT"),
                  disabledReason: needsConnection,
                },
              ]
            : []
        }
      />
    </>
  );
}

/** "Your day" (FR-BRD-11): now and next, then the day's blocks in order. */
export function DayCard({ board, isToday }: { board: Board; isToday: boolean }) {
  const { now, next } = isToday
    ? nowAndNext(board.dayBlocks, istMinutes())
    : { now: null, next: null };
  return (
    <Card>
      <AppText variant="heading" strong accessibilityRole="header">
        Your day
      </AppText>
      {now ? <AppText>{`Now: ${now.title} · until ${formatMinutes(now.endMin)}`}</AppText> : null}
      {next ? (
        <AppText tone="inkMuted">{`Next: ${next.title} at ${formatMinutes(next.startMin)}`}</AppText>
      ) : null}
      {board.dayBlocks.length === 0 ? (
        <AppText variant="small" tone="inkMuted">
          No plan for today yet.
        </AppText>
      ) : (
        board.dayBlocks.map((block) => (
          <View key={block.id} style={styles.block}>
            <AppText variant="small" tone="inkMuted" style={styles.time}>
              {formatMinutes(block.startMin)}
            </AppText>
            <AppText
              tone={block.done ? "inkMuted" : "ink"}
              style={[styles.grow, block.done ? styles.struck : null]}
            >
              {block.title}
            </AppText>
          </View>
        ))
      )}
    </Card>
  );
}

export function ApprovalsCard({ board }: { board: Board }) {
  return (
    <Card>
      <View style={styles.row}>
        <AppText variant="heading" strong accessibilityRole="header" style={styles.grow}>
          {`Approvals (${board.approvals.count})`}
        </AppText>
        <Button label="Review all" variant="ghost" onPress={() => router.push("/approvals")} />
      </View>
      {board.approvals.top.map((a) => (
        <View key={a.id}>
          <AppText strong>{a.title}</AppText>
          {a.reason ? (
            <AppText variant="small" tone="inkMuted">
              {a.reason}
            </AppText>
          ) : null}
        </View>
      ))}
    </Card>
  );
}

export function KeyDatesCard({ board }: { board: Board }) {
  const soon = board.keyDates.filter((k) => k.daysAway <= KEY_DATE_DAYS);
  if (soon.length === 0) return null;
  return (
    <Card>
      <AppText variant="heading" strong accessibilityRole="header">
        Key dates
      </AppText>
      {soon.map((k) => (
        <View key={k.keyDate.id} style={styles.row}>
          <AppText style={styles.grow} numberOfLines={1}>
            {k.keyDate.title}
          </AppText>
          <AppText
            variant="small"
            strong={k.daysAway <= 7}
            tone={k.daysAway <= 7 ? "attention" : "inkMuted"}
          >
            {k.daysAway === 0 ? "Today" : k.daysAway === 1 ? "Tomorrow" : `In ${k.daysAway} days`}
          </AppText>
        </View>
      ))}
    </Card>
  );
}

/** Life pillars (FR-BRD-02, DESIGN §8.8): score or "Not rated", the headline and "Next". */
export function PillarsCard({ board }: { board: Board }) {
  const { colors } = useTheme();
  return (
    <Card>
      <AppText variant="heading" strong accessibilityRole="header">
        Life pillars
      </AppText>
      {board.pillars.map((p, index) => (
        <Pressable
          key={p.id}
          accessibilityRole="button"
          accessibilityHint="Opens the pillar"
          onPress={() => router.push(`/pillars/${PILLARS[p.key].slug}`)}
          accessibilityLabel={`${p.name}: ${p.score === null ? "not rated" : `score ${p.score} out of 10`}${p.scoreDelta ? `, ${p.scoreDelta > 0 ? "up" : "down"} ${Math.abs(p.scoreDelta)}` : ""}. ${p.headlineSignal ?? ""} ${p.nextText ? `Next: ${p.nextText}` : ""}`}
          style={[
            styles.pillar,
            index > 0 && { borderTopWidth: size.border, borderTopColor: colors.line },
          ]}
        >
          <View style={styles.row}>
            <View style={styles.grow}>
              <PillarChip name={p.name} colour={pillarColour(colors, p.key)} />
            </View>
            <AppText strong>
              {p.score === null
                ? "Not rated"
                : `${p.score}/10${p.scoreDelta ? ` (${p.scoreDelta > 0 ? "+" : ""}${p.scoreDelta})` : ""}`}
            </AppText>
          </View>
          {p.headlineSignal ? <AppText variant="small">{p.headlineSignal}</AppText> : null}
          {p.nextText ? (
            <AppText variant="small" tone="inkMuted">
              {`Next: ${p.nextText}`}
            </AppText>
          ) : null}
        </Pressable>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: space[2] },
  struck: { textDecorationLine: "line-through" },
  block: { flexDirection: "row", gap: space[3], minHeight: size.touch, alignItems: "center" },
  time: { width: space[7] + space[4] },
  pillar: { gap: space[1], paddingVertical: space[2] },
});
