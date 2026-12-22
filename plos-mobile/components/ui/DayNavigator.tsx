import { addDays, formatDay } from "@/lib/dates";
import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { radius, size, space, useTheme } from "~/lib/theme";
import { AppText } from "./AppText";
import { Button } from "./Button";
import { IconButton } from "./IconButton";

/**
 * Day navigator (DESIGN §8.25): previous and next day around the date, and
 * "Today". Days after `max` can't be picked.
 */
export function DayNavigator({
  date,
  today,
  max,
  onChange,
}: {
  date: string;
  today: string;
  max?: string | undefined;
  onChange: (date: string) => void;
}) {
  const next = addDays(date, 1);
  return (
    <View style={styles.row}>
      <IconButton
        icon={ChevronLeft}
        label="Previous day"
        onPress={() => onChange(addDays(date, -1))}
      />
      <AppText strong style={styles.label} accessibilityLiveRegion="polite">
        {formatDay(date, { weekday: true, today })}
      </AppText>
      <IconButton
        icon={ChevronRight}
        label="Next day"
        disabled={max !== undefined && next > max}
        onPress={() => onChange(next)}
      />
      {date !== today ? (
        <Button label="Today" variant="ghost" onPress={() => onChange(today)} />
      ) : null}
    </View>
  );
}

const LABELS = ["Low", "Below average", "OK", "Good", "High"] as const;

/** Mood or energy 1–5 (the web's MoodControl): five labelled buttons, no emoji-only options. */
export function ScaleChoice({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number | null;
  onChange: (value: number) => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.scale}>
      <AppText variant="small" strong>
        {label}
      </AppText>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.options}>
        {LABELS.map((word, i) => {
          const n = i + 1;
          const selected = value === n;
          return (
            <Pressable
              key={word}
              accessibilityRole="radio"
              accessibilityLabel={`${n} ${word}`}
              accessibilityState={{ checked: selected }}
              style={[
                styles.option,
                selected
                  ? { backgroundColor: colors.accentSoft, borderColor: colors.accent }
                  : { borderColor: colors.line },
              ]}
              onPress={() => onChange(n)}
            >
              <AppText strong={selected} tone={selected ? "accent" : "ink"}>
                {String(n)}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.ends}>
        <AppText variant="small" tone="inkMuted">
          {LABELS[0]}
        </AppText>
        <AppText variant="small" tone="inkMuted">
          {LABELS[4]}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space[1] },
  label: { flex: 1, textAlign: "center" },
  scale: { gap: space[1] },
  options: { flexDirection: "row", gap: space[2] },
  option: {
    flex: 1,
    minHeight: size.controlH,
    borderWidth: size.border,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  ends: { flexDirection: "row", justifyContent: "space-between" },
});
