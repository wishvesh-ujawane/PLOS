import type { LucideIcon } from "lucide-react-native";
import { Pressable, StyleSheet } from "react-native";
import { feedback, radius, size, useTheme } from "~/lib/theme";
import { useBusy } from "./busy";

/**
 * Icon button (DESIGN §8.1): ghost, square, `control-h`, icon 20, always with
 * an accessible name. Long-press reads the name aloud via TalkBack (§17.1).
 */
export function IconButton({
  icon: Icon,
  label,
  onPress,
  disabled: off = false,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  const disabled = useBusy() || off;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={(size.touch - size.controlH) / 2}
      android_ripple={{ color: colors.surfaceSunken, borderless: true }}
      style={({ pressed }) => [
        styles.button,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
      onPress={onPress}
    >
      <Icon size={size.iconLg} color={colors.inkMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: size.controlH,
    height: size.controlH,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { transform: [{ scale: feedback.pressScale }] },
  disabled: { opacity: feedback.disabledOpacity },
});
