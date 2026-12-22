import { Check } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { radius, size, useTheme } from "~/lib/theme";
import { useBusy } from "./busy";

/** Round checkbox (DESIGN §8.4): 24 dp visual, 48 dp tap area; fills `accent` when done. */
const VISUAL = 24;

export function RoundCheck({
  checked,
  label,
  onChange,
  disabled: off = false,
}: {
  checked: boolean;
  /** What ticking does, e.g. "Mark 'Renew passport' done". */
  label: string;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  const disabled = useBusy() || off;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      hitSlop={(size.touch - VISUAL) / 2}
      style={styles.target}
      onPress={() => onChange(!checked)}
    >
      <View
        style={[
          styles.box,
          checked
            ? { backgroundColor: colors.accent, borderColor: colors.accent }
            : { borderColor: colors.lineStrong },
        ]}
      >
        {checked ? <Check size={size.icon} color={colors.onAccent} strokeWidth={3} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  target: { width: VISUAL, height: VISUAL },
  box: {
    width: VISUAL,
    height: VISUAL,
    borderRadius: radius.full,
    borderWidth: size.focusRing,
    alignItems: "center",
    justifyContent: "center",
  },
});
