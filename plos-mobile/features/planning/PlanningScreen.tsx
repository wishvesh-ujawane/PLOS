import { formatMinutes, istMinutes, todayIst } from "@/lib/dates";
import { nowAndNext, WORK_MODES, type WorkMode } from "@/lib/planning";
import { Clock } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { StatusChip } from "~/components/ui/Chip";
import { DayNavigator } from "~/components/ui/DayNavigator";
import { EmptyState } from "~/components/ui/EmptyState";
import { ListRow } from "~/components/ui/ListRow";
import { Notice } from "~/components/ui/Notice";
import { RoundCheck } from "~/components/ui/RoundCheck";
import { SegmentedControl } from "~/components/ui/SegmentedControl";
import { useToast } from "~/components/ui/Toast";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { estimateLabel } from "~/features/tasks/form";
import { ApiError } from "~/lib/api/client";
import { useSyncActions, useSyncStatus } from "~/lib/sync/provider";
import { size, space, useTheme } from "~/lib/theme";
import { useDay, usePlanningChanges } from "./hooks";
import { completeBlock, editBlock } from "./offline";
import { BlockSheet, ReviewSheet, ScheduleSheet } from "./PlanningSheets";
import { KIND_LABELS, type Block, type Proposal } from "./schemas";

const MODE_LABELS: Record<WorkMode, string> = {
  WFH: "WFH",
  WFO: "WFO",
  SATURDAY: "Sat",
  SUNDAY: "Sun",
};
const NEEDS_CONNECTION = "Needs a connection";

/**
 * Planning (PRD FR-PLN-*, DESIGN §14.4a, mobile): the day as a time-ordered
 * list, with the current block marked. Ticking and editing blocks work
 * offline; adding, scheduling, the work mode and re-planning need a connection.
 */
export function PlanningScreen() {
  const { colors } = useTheme();
  const today = todayIst();
  const [date, setDate] = useState(today);
  const { query, blocks } = useDay(date);
  const changes = usePlanningChanges(date);
  const { queueChange } = useSyncActions();
  const { online } = useSyncStatus();
  const toast = useToast();
  const [editing, setEditing] = useState<{ block: Block | null } | null>(null);
  const [scheduling, setScheduling] = useState<{
    id: string;
    title: string;
    estimateMin: number | null;
  } | null>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isToday = date === today;
  const { now } = isToday ? nowAndNext(blocks, istMinutes()) : { now: null };
  const failed = (err: unknown) =>
    setError(err instanceof ApiError ? err.message : "Couldn't do that. Try again.");

  async function tick(block: Block, done: boolean) {
    setError(null);
    try {
      if (done) await queueChange(completeBlock, { id: block.id, title: block.title });
      else
        await queueChange(editBlock, { id: block.id, title: block.title, patch: { done: false } });
    } catch {
      setError("Couldn't save that on this phone. Try again.");
    }
  }

  const propose = (which: "fill" | "replan") =>
    changes[which].mutate(undefined, { onSuccess: setProposal, onError: failed });

  return (
    <>
      <DayNavigator date={date} today={today} onChange={setDate} />
      {query.data ? (
        <SegmentedControl
          label="Day type"
          value={query.data.workMode}
          options={WORK_MODES.map((m) => ({ value: m, label: MODE_LABELS[m] }))}
          onChange={(workMode) => {
            if (!online)
              return setError(`Changing the day type: ${NEEDS_CONNECTION.toLowerCase()}.`);
            changes.workMode.mutate(workMode, { onError: failed });
          }}
        />
      ) : null}
      {error ? (
        <Notice
          tone="danger"
          action={
            error.includes("Reset the day") ? (
              <Button
                label="Reset the day"
                variant="ghost"
                onPress={() => changes.reset.mutate(undefined, { onError: failed })}
              />
            ) : undefined
          }
        >
          {error}
        </Notice>
      ) : null}
      <View style={styles.actions}>
        <Button
          label="New block"
          disabled={!online}
          accessibilityHint={online ? undefined : NEEDS_CONNECTION}
          onPress={() => setEditing({ block: null })}
        />
        <Button
          label="Fill free time"
          variant="secondary"
          disabled={!online}
          loading={changes.fill.isPending}
          accessibilityHint={online ? undefined : NEEDS_CONNECTION}
          onPress={() => propose("fill")}
        />
        <Button
          label="Re-plan with AI"
          variant="secondary"
          disabled={!online}
          loading={changes.replan.isPending}
          accessibilityHint={online ? undefined : NEEDS_CONNECTION}
          onPress={() => propose("replan")}
        />
      </View>
      <Card>
        <AppText variant="heading" strong accessibilityRole="header">
          Schedule
        </AppText>
        <QueryRegion
          query={{ ...query, data: query.data ? blocks : undefined }}
          what="this day's plan"
          isEmpty={(list) => list.length === 0}
          empty={
            <EmptyState
              title="Nothing planned for this day."
              explanation="Add a block, or fill free time with today's tasks."
            />
          }
        >
          {(list) =>
            list.map((block, index) => {
              const current = now?.id === block.id;
              return (
                <View
                  key={block.id}
                  style={[
                    styles.block,
                    block.containerId ? styles.inside : null,
                    index > 0 && { borderTopWidth: size.border, borderTopColor: colors.line },
                    current && { borderLeftWidth: size.focusRing, borderLeftColor: colors.accent },
                  ]}
                >
                  <RoundCheck
                    checked={block.done}
                    label={`Mark '${block.title}' ${block.done ? "not done" : "done"}`}
                    onChange={(done) => void tick(block, done)}
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityHint="Edit the block"
                    style={styles.grow}
                    onPress={() => setEditing({ block })}
                  >
                    <AppText
                      strong
                      tone={block.done ? "inkMuted" : "ink"}
                      style={block.done ? styles.struck : null}
                    >
                      {block.title}
                    </AppText>
                    <AppText variant="small" tone="inkMuted">
                      {`${formatMinutes(block.startMin)}–${formatMinutes(block.endMin)} · ${KIND_LABELS[block.kind]}`}
                    </AppText>
                  </Pressable>
                  {current ? <StatusChip label="Now" tone="accent" /> : null}
                  {block.waiting ? (
                    <View accessible accessibilityLabel="Waiting to sync">
                      <Clock size={size.icon} color={colors.inkMuted} />
                    </View>
                  ) : null}
                  {block.overlapsWith.length > 0 ? (
                    <StatusChip label="Overlaps" tone="attention" />
                  ) : null}
                </View>
              );
            })
          }
        </QueryRegion>
      </Card>
      {query.data && query.data.unscheduledTasks.length > 0 ? (
        <Card>
          <AppText variant="heading" strong accessibilityRole="header">
            {`Unscheduled today (${query.data.unscheduledTasks.length})`}
          </AppText>
          {query.data.unscheduledTasks.map((t, index) => (
            <ListRow
              key={t.id}
              first={index === 0}
              title={t.title}
              secondary={estimateLabel(t.estimateMin)}
              accessibilityHint={online ? "Schedule this task" : NEEDS_CONNECTION}
              onPress={online ? () => setScheduling(t) : undefined}
            />
          ))}
        </Card>
      ) : null}
      <BlockSheet date={date} target={editing} onClose={() => setEditing(null)} />
      <ScheduleSheet date={date} task={scheduling} onClose={() => setScheduling(null)} />
      <ReviewSheet
        date={date}
        proposal={proposal}
        onClose={() => {
          setProposal(null);
          toast("Plan review closed");
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  block: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.rowH,
    paddingVertical: space[2],
  },
  inside: { paddingLeft: space[5] },
  grow: { flex: 1 },
  struck: { textDecorationLine: "line-through" },
});
