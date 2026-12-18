import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { ListRow } from "~/components/ui/ListRow";
import { Sheet } from "~/components/ui/Sheet";
import { size, space, useTheme } from "~/lib/theme";
import { SETTINGS, shownGroups, type ShownDestination } from "./nav";

/** More (DESIGN §7.3): every other destination, in the §7.1 groups, then Settings. */
export function MoreSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const go = (item: ShownDestination) => {
    onClose();
    router.navigate(item.route);
  };
  return (
    <Sheet open={open} title="More" onClose={onClose}>
      {shownGroups().map((group) => (
        <View key={group.label ?? "home"} style={styles.group}>
          {group.label ? (
            <AppText variant="eyebrow" strong tone="inkMuted" accessibilityRole="header">
              {group.label.toUpperCase()}
            </AppText>
          ) : null}
          {group.items.map((item, index) => (
            <ListRow
              key={item.label}
              first={index === 0}
              title={item.label}
              icon={item.icon}
              onPress={() => go(item)}
            />
          ))}
        </View>
      ))}
      <View style={[styles.settings, { borderTopColor: colors.line }]}>
        <ListRow first title={SETTINGS.label} icon={SETTINGS.icon} onPress={() => go(SETTINGS)} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  group: { gap: space[1] },
  settings: { borderTopWidth: size.border, paddingTop: space[2] },
});
