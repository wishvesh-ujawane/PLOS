import { ArrowLeft, Sparkle } from "lucide-react-native";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { radius, size, space, useTheme } from "~/lib/theme";
import { AppText } from "../ui/AppText";

/**
 * Mobile app bar (DESIGN §7.3, §7.4a): 56 dp with the PLOS mark, or a back
 * arrow on detail screens, the title, and on the right the waiting-changes chip
 * and, on the Board, the search button.
 */
export function AppBar({
  title,
  onBack,
  action,
}: {
  title: string;
  /** Detail screens: shows the back arrow in place of the mark. */
  onBack?: (() => void) | undefined;
  action?: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.bar, { backgroundColor: colors.bg }]}>
      {onBack ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={(size.touch - size.mark) / 2}
          style={styles.lead}
          onPress={onBack}
        >
          <ArrowLeft size={size.iconLg} color={colors.ink} />
        </Pressable>
      ) : (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.lead, styles.mark, { backgroundColor: colors.accent }]}
        >
          <Sparkle size={size.icon} color={colors.onAccent} fill={colors.onAccent} />
        </View>
      )}
      <AppText
        variant="heading"
        strong
        numberOfLines={1}
        accessibilityRole="header"
        style={styles.title}
      >
        {title}
      </AppText>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    height: size.barH,
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingHorizontal: space[4],
  },
  lead: { width: size.mark, height: size.mark, alignItems: "center", justifyContent: "center" },
  mark: { borderRadius: radius.sm },
  title: { flex: 1 },
});
