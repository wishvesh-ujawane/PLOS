import { formatRelativeDay } from "@/lib/dates";
import { Clock } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { AiBadge } from "~/components/ui/AiBadge";
import { AppText } from "~/components/ui/AppText";
import { PillarChip, StatusChip } from "~/components/ui/Chip";
import { OpenMark } from "~/components/ui/OpenMark";
import { RoundCheck } from "~/components/ui/RoundCheck";
import { pillarColour, size, space, useTheme } from "~/lib/theme";
import { estimateLabel } from "./form";
import type { PillarOption } from "./schemas";
import type { TaskRowData } from "./waiting";

/**
 * Task row (DESIGN §8.4): the round check, then the title and its second line
 * (due label, pillar, project or subtasks, estimate), P1/P2 chips and the AI
 * badge. Tapping the row opens its details; the check never overlaps that.
 */
export function TaskRow({
  task,
  today,
  pillar,
  first,
  selected,
  onToggle,
  onOpen,
  onAiBadge,
}: {
  task: TaskRowData;
  today: string;
  pillar: PillarOption | undefined;
  first: boolean;
  /** Open beside the list (tablets). */
  selected?: boolean;
  onToggle: (done: boolean) => void;
  onOpen: () => void;
  onAiBadge: () => void;
}) {
  const { colors } = useTheme();
  const done = task.completedAt !== null;
  const dueDay =
    task.dueDate ?? (task.plannedFor && task.plannedFor >= today ? task.plannedFor : null);
  const due = dueDay ? formatRelativeDay(dueDay, today) : null;
  const context = [
    task.project?.title,
    task.subtaskCounts.total
      ? `${task.subtaskCounts.done}/${task.subtaskCounts.total} subtasks`
      : null,
    estimateLabel(task.estimateMin),
  ]
    .filter(Boolean)
    .join(" · ");
  const aiMade = task.source === "AI" || task.source === "REVIEW";

  return (
    <View
      style={[styles.row, !first && { borderTopWidth: size.border, borderTopColor: colors.line }]}
    >
      {selected ? <OpenMark /> : null}
      <RoundCheck
        checked={done}
        label={`Mark '${task.title}' ${done ? "not done" : "done"}`}
        onChange={onToggle}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityHint="Opens the task"
        accessibilityState={selected === undefined ? undefined : { selected }}
        style={styles.main}
        onPress={onOpen}
      >
        <View style={styles.titleLine}>
          {aiMade ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`'${task.title}' was made by AI. Why this or undo`}
              hitSlop={space[2]}
              disabled={!task.aiBadge}
              onPress={onAiBadge}
            >
              <AiBadge />
            </Pressable>
          ) : null}
          <AppText
            strong
            numberOfLines={2}
            tone={done ? "inkMuted" : "ink"}
            style={[styles.title, done && styles.struck]}
          >
            {task.title}
          </AppText>
          {task.waiting ? (
            <View accessible accessibilityLabel="Waiting to sync">
              <Clock size={size.icon} color={colors.inkMuted} />
            </View>
          ) : null}
        </View>
        <View style={styles.meta}>
          {due ? (
            <AppText variant="small" tone={task.isOverdue ? "attention" : "inkMuted"}>
              {task.isOverdue ? `Overdue · ${due}` : due}
            </AppText>
          ) : null}
          {pillar ? (
            <PillarChip name={pillar.name} colour={pillarColour(colors, pillar.key)} />
          ) : null}
          {context ? (
            <AppText variant="small" tone="inkMuted">
              {context}
            </AppText>
          ) : null}
          {task.priority === "P1" || task.priority === "P2" ? (
            <StatusChip
              label={task.priority}
              tone={task.priority === "P1" ? "danger" : "attention"}
            />
          ) : null}
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: size.rowH,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space[3],
    paddingVertical: space[3],
  },
  main: { flex: 1, gap: space[1] },
  titleLine: { flexDirection: "row", alignItems: "center", gap: space[2] },
  title: { flexShrink: 1 },
  struck: { textDecorationLine: "line-through" },
  meta: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space[2] },
});
