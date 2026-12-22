import type { ComponentRef, Ref } from "react";
import { ActivityIndicator, Pressable, StyleSheet, type PressableProps } from "react-native";
import { feedback, radius, size, space, useTheme, type Palette } from "~/lib/theme";
import { AppText } from "./AppText";
import { useBusy } from "./busy";

/** Button (DESIGN §8.1). One primary per visible region; verb-first labels. */
export type ButtonVariant = "primary" | "secondary" | "ghost" | "destructive" | "destructive-ghost";

export type ButtonHandle = ComponentRef<typeof Pressable>;

export interface ButtonProps extends Omit<PressableProps, "children" | "style"> {
  label: string;
  variant?: ButtonVariant;
  /** Shows a spinner, keeps the label and width, and disables the button. */
  loading?: boolean;
  /** Stretches to the width of its container (forms). */
  fill?: boolean;
  /** To move the screen reader's focus here. */
  ref?: Ref<ButtonHandle>;
}

function look(variant: ButtonVariant, colors: Palette) {
  switch (variant) {
    case "primary":
      return { fill: colors.accent, ink: colors.onAccent, border: colors.accent };
    case "secondary":
      return { fill: colors.surface, ink: colors.ink, border: colors.lineStrong };
    case "ghost":
      return { fill: "transparent", ink: colors.ink, border: "transparent" };
    case "destructive":
      return { fill: colors.danger, ink: colors.onDanger, border: colors.danger };
    case "destructive-ghost":
      return { fill: "transparent", ink: colors.danger, border: "transparent" };
    default: {
      const exhaustive: never = variant;
      return exhaustive;
    }
  }
}

export function Button({
  label,
  variant = "primary",
  loading = false,
  fill = false,
  disabled: off,
  ...props
}: ButtonProps) {
  const disabled = useBusy() || off;
  const { colors } = useTheme();
  const { fill: background, ink, border } = look(variant, colors);
  const inactive = Boolean(disabled) || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      // 44 dp tall (DESIGN §6.2) with a 48 dp touch target (§17.1).
      hitSlop={(size.touch - size.controlH) / 2}
      style={({ pressed }) => [
        styles.base,
        { backgroundColor: background, borderColor: border },
        fill && styles.fill,
        pressed && styles.pressed,
        Boolean(disabled) && !loading && styles.disabled,
      ]}
      {...props}
    >
      {loading ? <ActivityIndicator size="small" color={ink} /> : null}
      <AppText strong style={{ color: ink }} numberOfLines={1}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: size.controlH,
    paddingHorizontal: space[4],
    borderRadius: radius.md,
    borderWidth: size.border,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space[2],
    alignSelf: "flex-start",
  },
  fill: { alignSelf: "stretch" },
  pressed: { transform: [{ scale: feedback.pressScale }] },
  disabled: { opacity: feedback.disabledOpacity },
});
