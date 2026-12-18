import { StyleSheet, View } from "react-native";
import { radius, size, space, text, useTheme } from "~/lib/theme";
import { AppText } from "./AppText";

/** Count badge (DESIGN §8.5): only for a number above zero; never a dot alone. */
export function CountBadge({ count, label }: { count: number; label: string }) {
  const { colors } = useTheme();
  if (count <= 0) return null;
  return (
    <View
      accessible
      accessibilityLabel={`${count} ${label}`}
      style={[styles.badge, { backgroundColor: colors.attention }]}
    >
      <AppText variant="eyebrow" strong style={[styles.count, { color: colors.surface }]}>
        {count > 99 ? "99+" : String(count)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    minWidth: size.badgeH,
    height: size.badgeH,
    borderRadius: radius.full,
    paddingHorizontal: space[1],
    alignItems: "center",
    justifyContent: "center",
  },
  count: { lineHeight: text.eyebrow.fontSize, fontVariant: ["tabular-nums"] },
});
