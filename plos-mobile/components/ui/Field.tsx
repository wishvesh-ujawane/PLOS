import { CircleX } from "lucide-react-native";
import { forwardRef, useState } from "react";
import {
  StyleSheet,
  TextInput,
  View,
  type TextInputInstance,
  type TextInputProps,
} from "react-native";
import { radius, size, space, text, useTheme } from "~/lib/theme";
import { AppText } from "./AppText";
import { useBusy } from "./busy";

/**
 * Labelled text field (DESIGN §9.1–§9.3): a visible label, an optional hint,
 * the control, then the error. Paste and password managers are allowed.
 */
export interface FieldProps extends Omit<TextInputProps, "style" | "ref"> {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
  /** Shown after the control, e.g. "hrs". Put the unit in `accessibilityLabel` too. */
  unit?: string | undefined;
}

export const Field = forwardRef<TextInputInstance, FieldProps>(function Field(
  { label, hint, error, unit, onFocus, onBlur, editable, onChangeText, ...props },
  ref,
) {
  const { colors } = useTheme();
  const busy = useBusy();
  const [focused, setFocused] = useState(false);
  const borderColor = error ? colors.danger : focused ? colors.accent : colors.lineStrong;
  const control = (
    <TextInput
      ref={ref}
      editable={!busy && editable !== false}
      // A last key still on its way when the save began.
      onChangeText={busy ? undefined : onChangeText}
      accessibilityLabel={label}
      accessibilityHint={[hint, error].filter(Boolean).join(" ") || undefined}
      aria-invalid={error ? true : undefined}
      placeholderTextColor={colors.inkMuted}
      selectionColor={colors.accent}
      maxFontSizeMultiplier={2}
      style={[
        styles.input,
        { backgroundColor: colors.surfaceSunken, borderColor, color: colors.ink },
        focused && !error && styles.focused,
        unit ? styles.beside : undefined,
      ]}
      onFocus={(event) => {
        setFocused(true);
        onFocus?.(event);
      }}
      onBlur={(event) => {
        setFocused(false);
        onBlur?.(event);
      }}
      {...props}
    />
  );
  return (
    <View style={styles.field}>
      <AppText variant="small" strong>
        {label}
      </AppText>
      {hint ? (
        <AppText variant="small" tone="inkMuted">
          {hint}
        </AppText>
      ) : null}
      {unit ? (
        <View style={styles.withUnit}>
          {control}
          <AppText tone="inkMuted" importantForAccessibility="no">
            {unit}
          </AppText>
        </View>
      ) : (
        control
      )}
      {error ? (
        <View style={styles.error} accessibilityLiveRegion="polite">
          <CircleX size={size.icon} color={colors.danger} />
          <AppText variant="small" tone="danger" style={styles.errorText}>
            {error}
          </AppText>
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  field: { gap: space[1] },
  input: {
    minHeight: size.controlH,
    borderWidth: size.border,
    borderRadius: radius.md,
    paddingHorizontal: space[3],
    // Input text is one step larger than body on a phone, as on the web.
    fontSize: text.subheading.fontSize,
  },
  focused: { borderWidth: size.focusRing },
  withUnit: { flexDirection: "row", alignItems: "center", gap: space[2] },
  beside: { flex: 1 },
  error: { flexDirection: "row", alignItems: "center", gap: space[1] },
  errorText: { flex: 1 },
});
