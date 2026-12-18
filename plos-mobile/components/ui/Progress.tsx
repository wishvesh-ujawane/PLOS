import { StyleSheet, View } from "react-native";
import { radius, space, useTheme } from "~/lib/theme";
import { AppText } from "./AppText";

/**
 * Linear progress bar (DESIGN §8.10): 8 dp, `line` track, `accent` fill, fully
 * rounded, always with its value as text. `value` is 0–1, or null while unknown.
 */
const HEIGHT = 8;

export function Progress({
  value,
  label,
  caption,
}: {
  value: number | null;
  /** The accessible name, e.g. "Downloading the update". */
  label: string;
  /** The text value shown under the bar, e.g. "62%". */
  caption: string;
}) {
  const { colors } = useTheme();
  const percent = value === null ? 0 : Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={value === null ? { text: caption } : { min: 0, max: 100, now: percent }}
      style={styles.wrap}
    >
      <View style={[styles.track, { backgroundColor: colors.line }]}>
        <View style={[styles.fill, { backgroundColor: colors.accent, width: `${percent}%` }]} />
      </View>
      <AppText variant="small" tone="inkMuted">
        {caption}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space[1], alignSelf: "stretch" },
  track: { height: HEIGHT, borderRadius: radius.full, overflow: "hidden" },
  fill: { height: HEIGHT, borderRadius: radius.full },
});
