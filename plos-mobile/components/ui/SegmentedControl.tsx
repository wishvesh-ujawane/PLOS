import { Pressable, StyleSheet, View } from "react-native";
import { radius, size, space, useTheme } from "~/lib/theme";
import { AppText } from "./AppText";

/** Segmented control (DESIGN §7.6): switches views of the same data, at most 4 segments. */
export function SegmentedControl<V extends string>({
  label,
  value,
  options,
  onChange,
}: {
  /** What the control switches, for TalkBack. */
  label: string;
  value: V;
  options: readonly { value: V; label: string }[];
  onChange: (value: V) => void;
}) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={label}
      style={[styles.track, { backgroundColor: colors.surfaceSunken }]}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            style={[
              styles.segment,
              selected && { backgroundColor: colors.surface, borderColor: colors.line },
            ]}
            onPress={() => onChange(option.value)}
          >
            <AppText strong={selected} tone={selected ? "ink" : "inkMuted"} numberOfLines={1}>
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: "row", borderRadius: radius.md, padding: space[1] / 2 },
  segment: {
    flex: 1,
    minHeight: size.controlH - space[1],
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    borderWidth: size.border,
    borderColor: "transparent",
    paddingHorizontal: space[2],
  },
});
