import { useState } from "react";
import { Pressable, StyleSheet, Switch, View } from "react-native";
import { radius, size, space, useTheme } from "~/lib/theme";
import { AppText } from "./AppText";
import { useBusy } from "./busy";
import { Field } from "./Field";
import { Sheet } from "./Sheet";

/** A labelled switch with an optional one-line description (DESIGN §9). */
export function SwitchField({
  label,
  description,
  value,
  onChange,
  disabled: off = false,
  accessibilityLabel = label,
}: {
  label: string;
  description?: string | undefined;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  /** For a label that repeats on the screen, e.g. "Morning brief: Push". */
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  const disabled = useBusy() || off;
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={description}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      style={styles.switchRow}
      onPress={() => onChange(!value)}
    >
      <View style={styles.switchText}>
        <AppText strong>{label}</AppText>
        {description ? (
          <AppText variant="small" tone="inkMuted">
            {description}
          </AppText>
        ) : null}
      </View>
      <Switch
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        trackColor={{ false: colors.surfaceSunken, true: colors.accentLine }}
        thumbColor={value ? colors.accent : colors.lineStrong}
        importantForAccessibility="no-hide-descendants"
      />
    </Pressable>
  );
}

export interface Choice<V extends string> {
  value: V;
  label: string;
}

/**
 * A choice from a list (the web's select): shows the label and the chosen
 * value; tapping opens a sheet of options with the current one ticked.
 */
export function ChoiceField<V extends string>({
  label,
  value,
  choices,
  onChange,
  error,
}: {
  label: string;
  value: V;
  choices: readonly Choice<V>[];
  onChange: (value: V) => void;
  error?: string | undefined;
}) {
  const { colors } = useTheme();
  const busy = useBusy();
  const [open, setOpen] = useState(false);
  const current = choices.find((c) => c.value === value)?.label ?? "";
  return (
    <View style={styles.field}>
      <AppText variant="small" strong>
        {label}
      </AppText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current}`}
        accessibilityHint={error ? `${error} Opens the choices.` : "Opens the choices."}
        accessibilityState={{ disabled: busy }}
        disabled={busy}
        style={[
          styles.control,
          {
            backgroundColor: colors.surfaceSunken,
            borderColor: error ? colors.danger : colors.lineStrong,
          },
        ]}
        onPress={() => setOpen(true)}
      >
        <AppText numberOfLines={1}>{current}</AppText>
      </Pressable>
      {error ? (
        <AppText variant="small" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}
      <Sheet open={open} title={label} onClose={() => setOpen(false)}>
        <View accessibilityRole="radiogroup">
          {choices.map((choice) => {
            const selected = choice.value === value;
            return (
              <Pressable
                key={choice.value}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                style={styles.option}
                onPress={() => {
                  setOpen(false);
                  onChange(choice.value);
                }}
              >
                <AppText strong={selected} tone={selected ? "accent" : "ink"}>
                  {choice.label}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      </Sheet>
    </View>
  );
}

/**
 * A calendar day as `YYYY-MM-DD` (IST), typed or picked from shortcuts. The
 * caller validates it with the shared schema.
 */
export function DateField({
  label,
  value,
  onChange,
  shortcuts,
  error,
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  shortcuts: readonly { label: string; value: string }[];
  error?: string | undefined;
  hint?: string | undefined;
}) {
  const { colors } = useTheme();
  const busy = useBusy();
  return (
    <View style={styles.field}>
      <Field
        label={label}
        hint={hint ?? "YYYY-MM-DD"}
        error={error}
        value={value}
        placeholder="YYYY-MM-DD"
        keyboardType="numbers-and-punctuation"
        maxLength={10}
        autoCorrect={false}
        onChangeText={onChange}
      />
      <View style={styles.shortcuts}>
        {shortcuts.map((s) => (
          <Pressable
            key={s.label}
            accessibilityRole="button"
            accessibilityLabel={`${label}: ${s.label}`}
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            hitSlop={space[2]}
            style={[styles.shortcut, { borderColor: colors.line }]}
            onPress={() => onChange(s.value)}
          >
            <AppText variant="small">{s.label}</AppText>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  switchRow: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: size.touch },
  switchText: { flex: 1, gap: space[1] / 2 },
  field: { gap: space[1] },
  control: {
    minHeight: size.controlH,
    borderWidth: size.border,
    borderRadius: radius.md,
    paddingHorizontal: space[3],
    justifyContent: "center",
  },
  option: { minHeight: size.controlH, justifyContent: "center" },
  shortcuts: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  shortcut: {
    borderWidth: size.border,
    borderRadius: radius.sm,
    paddingHorizontal: space[2],
    paddingVertical: space[1],
  },
});
