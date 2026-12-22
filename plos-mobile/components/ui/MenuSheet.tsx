import { Pressable, StyleSheet, View } from "react-native";
import { size, space, useTheme } from "~/lib/theme";
import { AppText } from "./AppText";
import { Sheet } from "./Sheet";

/**
 * A row's "more" menu on a phone (DESIGN §8.16, §17.1): a sheet of actions,
 * 44 dp at least, with destructive actions last, after a divider. A disabled
 * action says why (e.g. "Needs a connection").
 */
export interface MenuAction {
  label: string;
  onPress: () => void;
  destructive?: boolean;
  /** Shown under the label and read by TalkBack when the action is disabled. */
  disabledReason?: string | undefined;
}

export function MenuSheet({
  open,
  title,
  actions,
  onClose,
}: {
  open: boolean;
  title: string;
  actions: MenuAction[];
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const plain = actions.filter((a) => !a.destructive);
  const destructive = actions.filter((a) => a.destructive);
  const row = (action: MenuAction) => {
    const disabled = action.disabledReason !== undefined;
    return (
      <Pressable
        key={action.label}
        accessibilityRole="menuitem"
        accessibilityState={{ disabled }}
        accessibilityHint={action.disabledReason}
        disabled={disabled}
        android_ripple={{ color: colors.surfaceSunken }}
        style={styles.item}
        onPress={() => {
          onClose();
          action.onPress();
        }}
      >
        <AppText
          tone={action.destructive ? "danger" : "ink"}
          style={disabled ? { color: colors.inkMuted } : undefined}
        >
          {action.label}
        </AppText>
        {action.disabledReason ? (
          <AppText variant="small" tone="inkMuted">
            {action.disabledReason}
          </AppText>
        ) : null}
      </Pressable>
    );
  };
  return (
    <Sheet open={open} title={title} onClose={onClose}>
      <View accessibilityRole="menu">
        {plain.map(row)}
        {destructive.length > 0 ? (
          <View style={[styles.divider, { borderTopColor: colors.line }]}>
            {destructive.map(row)}
          </View>
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  item: { minHeight: size.controlH, justifyContent: "center", paddingVertical: space[2] },
  divider: { borderTopWidth: size.border, marginTop: space[1], paddingTop: space[1] },
});
