import { isPillarKey } from "@/lib/pillars";
import { ArrowUpRight, MoreHorizontal } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { IconButton } from "~/components/ui/IconButton";
import { RoundCheck } from "~/components/ui/RoundCheck";
import { pillarColour, radius, size, space, useTheme } from "~/lib/theme";
import { estimateLabel } from "~/features/tasks/form";
import type { RankedItem } from "./schemas";

/**
 * Action item (DESIGN §8.6): rank, the check (tasks) or open, the title and
 * why it's here, the pillar dot and the effort, and a menu for Why this,
 * Snooze and Not relevant.
 */
export function ActionItem({
  item,
  rank,
  done,
  first,
  onToggle,
  onMenu,
}: {
  item: RankedItem;
  rank: number;
  done: boolean;
  first: boolean;
  onToggle: () => void;
  onMenu: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={[styles.row, !first && { borderTopWidth: size.border, borderTopColor: colors.line }]}
    >
      <AppText variant="small" strong tone="inkMuted" style={styles.rank}>
        {String(rank)}
      </AppText>
      {item.kind === "TASK" ? (
        <RoundCheck
          checked={done}
          label={`Mark '${item.title}' done`}
          disabled={done}
          onChange={onToggle}
        />
      ) : (
        // Opening a goal, key date or alert completes nothing, so it has no tick.
        <IconButton icon={ArrowUpRight} label={`Open '${item.title}'`} onPress={onToggle} />
      )}
      <View style={styles.main}>
        <AppText
          strong
          numberOfLines={2}
          tone={done ? "inkMuted" : "ink"}
          style={done ? styles.struck : null}
        >
          {item.title}
        </AppText>
        <AppText variant="small" tone="inkMuted" numberOfLines={2}>
          {item.reason}
        </AppText>
        <View style={styles.meta}>
          {item.pillarKey && isPillarKey(item.pillarKey) ? (
            <View style={[styles.dot, { backgroundColor: pillarColour(colors, item.pillarKey) }]} />
          ) : null}
          <AppText variant="small" tone="inkMuted">
            {estimateLabel(item.effortMin) ?? ""}
          </AppText>
        </View>
      </View>
      <IconButton icon={MoreHorizontal} label={`More for '${item.title}'`} onPress={onMenu} />
    </View>
  );
}

const DOT = 8;

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space[3],
    paddingVertical: space[3],
    minHeight: size.rowH,
  },
  rank: { width: space[3], marginTop: space[1] / 2 },
  main: { flex: 1, gap: space[1] / 2 },
  meta: { flexDirection: "row", alignItems: "center", gap: space[2] },
  dot: { width: DOT, height: DOT, borderRadius: radius.full },
  struck: { textDecorationLine: "line-through" },
});
