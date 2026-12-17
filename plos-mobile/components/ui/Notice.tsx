import { CircleCheck, CircleX, Info, TriangleAlert, type LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { radius, size, space, text, useTheme, type Palette } from "~/lib/theme";
import { AppText } from "./AppText";

/** Inline notice (DESIGN §8.13). Icon + text: colour is never the only signal. */
export type NoticeTone = "neutral" | "success" | "attention" | "danger";

const TONES: Record<NoticeTone, { fill: keyof Palette; icon: LucideIcon; ink: keyof Palette }> = {
  neutral: { fill: "surfaceSunken", icon: Info, ink: "inkMuted" },
  success: { fill: "accentSoft", icon: CircleCheck, ink: "accent" },
  attention: { fill: "attentionSoft", icon: TriangleAlert, ink: "attention" },
  danger: { fill: "dangerSoft", icon: CircleX, ink: "danger" },
};

export function Notice({
  tone = "neutral",
  action,
  children,
}: {
  tone?: NoticeTone;
  /** Optional action, e.g. a ghost button. */
  action?: ReactNode;
  children: string;
}) {
  const { colors } = useTheme();
  const { fill, icon: Icon, ink } = TONES[tone];
  return (
    <View
      // Errors are announced at once; other notices when the screen reader is free.
      accessibilityRole={tone === "danger" ? "alert" : "summary"}
      accessibilityLiveRegion={tone === "danger" ? "assertive" : "polite"}
      style={[styles.notice, { backgroundColor: colors[fill] }]}
    >
      <Icon size={size.icon} color={colors[ink]} style={styles.icon} />
      <AppText style={styles.text}>{children}</AppText>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space[2],
    borderRadius: radius.md,
    paddingHorizontal: space[3],
    paddingVertical: space[2],
  },
  // Centres the icon on the first line of text.
  icon: { marginTop: (text.body.lineHeight - size.icon) / 2 },
  text: { flex: 1 },
});
