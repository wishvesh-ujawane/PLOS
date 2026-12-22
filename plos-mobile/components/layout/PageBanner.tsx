import { CircleX, TriangleAlert, WifiOff, type LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { size, space, text, useTheme, type Palette } from "~/lib/theme";
import { AppText } from "../ui/AppText";

/**
 * Page banner (DESIGN §8.13, §17.2): full width below the app bar. At most one
 * at a time; the caller picks it by priority. Icon + text, never colour alone.
 */
export type BannerTone = "neutral" | "attention" | "danger";

const TONES: Record<BannerTone, { fill: keyof Palette; ink: keyof Palette; icon: LucideIcon }> = {
  neutral: { fill: "surfaceSunken", ink: "inkMuted", icon: WifiOff },
  attention: { fill: "attentionSoft", ink: "attention", icon: TriangleAlert },
  danger: { fill: "dangerSoft", ink: "danger", icon: CircleX },
};

export function PageBanner({
  tone,
  message,
  action,
}: {
  tone: BannerTone;
  message: string;
  action?: ReactNode;
}) {
  const { colors } = useTheme();
  const { fill, ink, icon: Icon } = TONES[tone];
  return (
    <View
      accessibilityRole="summary"
      accessibilityLiveRegion="polite"
      style={[styles.banner, { backgroundColor: colors[fill] }]}
    >
      <Icon size={size.icon} color={colors[ink]} style={styles.icon} />
      <AppText style={styles.text}>{message}</AppText>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space[2],
    paddingHorizontal: space[4],
    paddingVertical: space[2],
  },
  icon: { marginTop: (text.body.lineHeight - size.icon) / 2 },
  text: { flex: 1 },
});
