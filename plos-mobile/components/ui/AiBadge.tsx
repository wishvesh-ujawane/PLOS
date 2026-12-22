import { StyleSheet, View } from "react-native";
import { radius, size, space, useTheme } from "~/lib/theme";
import { AppText } from "./AppText";

/** AI badge (DESIGN §3.5): "AI" in a dashed outline, on what the AI made or suggests. */
export function AiBadge() {
  const { colors } = useTheme();
  return (
    <View style={[styles.badge, { borderColor: colors.lineStrong }]}>
      <AppText variant="eyebrow" tone="inkMuted">
        AI
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    borderWidth: size.border,
    borderStyle: "dashed",
    borderRadius: radius.sm,
    paddingHorizontal: space[1],
  },
});
