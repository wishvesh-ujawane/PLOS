import type { LucideIcon } from "lucide-react-native";
import { Menu, Plus } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { feedback, radius, size, space, useTheme } from "~/lib/theme";
import { AppText } from "../ui/AppText";
import { useKeyboardTop } from "../ui/use-keyboard";

/**
 * Bottom tab bar (DESIGN §7.3): Board · Today · Capture · Chat · More, 56 dp
 * plus the safe-area inset. Capture is the centre `accent` circle; More opens
 * the sheet of every destination. It hides while the keyboard is open.
 */
export interface TabItem {
  key: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
  onPress: () => void;
}

function Tab({ label, icon: Icon, active, onPress }: Omit<TabItem, "key">) {
  const { colors } = useTheme();
  const ink = active ? colors.accent : colors.inkMuted;
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
      style={[styles.tab, active && { backgroundColor: colors.accentSoft }]}
      onPress={onPress}
    >
      <Icon size={size.iconLg} color={ink} />
      <AppText variant="eyebrow" strong style={{ color: ink }}>
        {label}
      </AppText>
    </Pressable>
  );
}

export function TabBar({
  left,
  right,
  onCapture,
  onMore,
}: {
  /** Board and Today. */
  left: [TabItem, TabItem];
  /** Chat. */
  right: TabItem;
  onCapture: () => void;
  onMore: () => void;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  if (useKeyboardTop() !== null) return null;
  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.bar,
        {
          backgroundColor: colors.surfaceNav,
          borderTopColor: colors.line,
          paddingBottom: insets.bottom,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      {left.map(({ key, ...tab }) => (
        <Tab key={key} {...tab} />
      ))}
      <View style={styles.centre}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Capture"
          style={({ pressed }) => [
            styles.capture,
            { backgroundColor: colors.accent },
            pressed && styles.pressed,
          ]}
          onPress={onCapture}
        >
          <Plus size={size.iconLg} color={colors.onAccent} />
        </Pressable>
      </View>
      <Tab {...right} />
      <Tab label="More" icon={Menu} active={false} onPress={onMore} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", borderTopWidth: size.border },
  tab: {
    flex: 1,
    height: size.barH - space[2],
    margin: space[1],
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    gap: space[1] / 2,
  },
  centre: { flex: 1, height: size.barH, alignItems: "center", justifyContent: "center" },
  capture: {
    width: size.capture,
    height: size.capture,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { transform: [{ scale: feedback.pressScale }] },
});
