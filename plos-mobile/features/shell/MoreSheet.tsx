import { router } from "expo-router";
import { Search } from "lucide-react-native";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { CountBadge } from "~/components/ui/CountBadge";
import { ListRow } from "~/components/ui/ListRow";
import { Sheet } from "~/components/ui/Sheet";
import { useApprovals } from "~/features/approvals/hooks";
import { useInboxList } from "~/features/inbox/hooks";
import { size, space, useTheme } from "~/lib/theme";
import { SETTINGS, shownGroups, type ShownDestination } from "./nav";

/** More (DESIGN §7.3): search, every other destination in the §7.1 groups, then Settings. */
export function MoreSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} title="More" onClose={onClose}>
      <Destinations onClose={onClose} />
    </Sheet>
  );
}

/** Mounted only while More is open, so its counts are read then. */
function Destinations({ onClose }: { onClose: () => void }) {
  const { colors } = useTheme();
  const approvals = useApprovals().count;
  const inbox = useInboxList("NEW").rows.length;
  const waiting: Partial<Record<string, number>> = { "/approvals": approvals, "/inbox": inbox };
  const go = (item: ShownDestination) => {
    onClose();
    router.navigate(item.route);
  };
  const row = (item: ShownDestination, first: boolean): ReactNode => {
    const count = waiting[String(item.route)] ?? 0;
    return (
      <ListRow
        key={item.label}
        first={first}
        title={item.label}
        icon={item.icon}
        accessibilityLabel={count > 0 ? `${item.label}, ${count} waiting` : undefined}
        trailing={<CountBadge count={count} label="waiting" />}
        onPress={() => go(item)}
      />
    );
  };
  return (
    <>
      <View style={[styles.search, { borderBottomColor: colors.line }]}>
        <ListRow
          first
          title="Search"
          icon={Search}
          onPress={() => {
            onClose();
            router.push("/search");
          }}
        />
      </View>
      {shownGroups().map((group) => (
        <View key={group.label ?? "home"} style={styles.group}>
          {group.label ? (
            <AppText variant="eyebrow" strong tone="inkMuted" accessibilityRole="header">
              {group.label.toUpperCase()}
            </AppText>
          ) : null}
          {group.items.map((item, index) => row(item, index === 0))}
        </View>
      ))}
      <View style={[styles.settings, { borderTopColor: colors.line }]}>{row(SETTINGS, true)}</View>
    </>
  );
}

const styles = StyleSheet.create({
  search: { borderBottomWidth: size.border, paddingBottom: space[2] },
  group: { gap: space[1] },
  settings: { borderTopWidth: size.border, paddingTop: space[2] },
});
