import { Check } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { radius, size, space, useTheme, type Palette } from "~/lib/theme";
import { AppText } from "./AppText";
import { useBusy } from "./busy";

/** Filter chip (DESIGN §8.5): outline; selected = `accent-soft`, `accent` text and a check. */
export function FilterChip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const busy = useBusy();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected, disabled: busy }}
      disabled={busy}
      hitSlop={space[2]}
      style={[
        styles.chip,
        styles.filter,
        selected
          ? { backgroundColor: colors.accentSoft, borderColor: colors.accentLine }
          : { borderColor: colors.line },
      ]}
      onPress={onPress}
    >
      {selected ? <Check size={size.icon} color={colors.accent} /> : null}
      <AppText variant="small" strong={selected} tone={selected ? "accent" : "ink"}>
        {label}
      </AppText>
    </Pressable>
  );
}

export type ChipTone = "accent" | "attention" | "danger" | "neutral";

const TONES: Record<
  ChipTone,
  { fill: keyof Palette; ink: "accent" | "attention" | "danger" | "inkMuted" }
> = {
  accent: { fill: "accentSoft", ink: "accent" },
  attention: { fill: "attentionSoft", ink: "attention" },
  danger: { fill: "dangerSoft", ink: "danger" },
  neutral: { fill: "surfaceSunken", ink: "inkMuted" },
};

/** Status chip (DESIGN §8.5): text is always present; the colour only repeats it. */
export function StatusChip({ label, tone = "neutral" }: { label: string; tone?: ChipTone }) {
  const { colors } = useTheme();
  const { fill, ink } = TONES[tone];
  return (
    <View style={[styles.chip, { backgroundColor: colors[fill] }]}>
      <AppText variant="small" strong tone={ink}>
        {label}
      </AppText>
    </View>
  );
}

/** Pillar chip (DESIGN §8.5): `surface-sunken`, the pillar's dot and its name. */
export function PillarChip({ name, colour }: { name: string; colour: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.chip, { backgroundColor: colors.surfaceSunken }]}>
      <View style={[styles.dot, { backgroundColor: colour }]} />
      <AppText variant="small" tone="inkMuted">
        {name}
      </AppText>
    </View>
  );
}

const DOT = 8;

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: space[1],
    borderRadius: radius.sm,
    paddingHorizontal: space[2],
    paddingVertical: space[1] / 2,
  },
  filter: { borderWidth: size.border, minHeight: size.controlH - space[3] },
  dot: { width: DOT, height: DOT, borderRadius: radius.full },
});
