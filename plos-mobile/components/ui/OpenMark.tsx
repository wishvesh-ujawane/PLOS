import { StyleSheet, View } from "react-native";
import { radius, size, space, useTheme } from "~/lib/theme";

/**
 * Marks the row whose item is open beside the list: `accent-soft` with the active
 * rule on its left (DESIGN §7.2). First child of the row; the row's button also says
 * it is selected, so colour is never the only signal.
 */
export function OpenMark() {
  const { colors } = useTheme();
  return (
    <View pointerEvents="none" style={[styles.mark, { backgroundColor: colors.accentSoft }]}>
      <View style={[styles.rule, { backgroundColor: colors.accent }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  mark: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: -space[2],
    right: -space[2],
    borderRadius: radius.sm,
    overflow: "hidden",
  },
  rule: { width: size.activeRule, height: "100%" },
});
