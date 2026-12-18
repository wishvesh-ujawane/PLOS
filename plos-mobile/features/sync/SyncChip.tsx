import { router } from "expo-router";
import { RefreshCw } from "lucide-react-native";
import { Pressable, StyleSheet } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { useSyncStatus } from "~/lib/sync/provider";
import { radius, size, space, useTheme } from "~/lib/theme";

/**
 * The app bar's chip for changes waiting to be sent (DESIGN §17.2): sync icon
 * and "3 waiting". It opens Sync, and disappears once everything is sent.
 */
export function SyncChip() {
  const { colors } = useTheme();
  const { waiting } = useSyncStatus();
  if (waiting === 0) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${waiting} ${waiting === 1 ? "change" : "changes"} waiting to sync`}
      accessibilityHint="Opens Sync"
      hitSlop={(size.touch - size.mark) / 2}
      style={[styles.chip, { backgroundColor: colors.surfaceSunken }]}
      onPress={() => router.push("/settings/sync")}
    >
      <RefreshCw size={size.icon} color={colors.inkMuted} />
      <AppText variant="small" tone="inkMuted" style={styles.count}>
        {`${waiting} waiting`}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1],
    minHeight: size.mark,
    paddingHorizontal: space[2],
    borderRadius: radius.sm,
  },
  count: { fontVariant: ["tabular-nums"] },
});
