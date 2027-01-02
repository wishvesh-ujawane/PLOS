import { ChevronRight, type LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { size, space, useTheme } from "~/lib/theme";
import { AppText } from "./AppText";
import { OpenMark } from "./OpenMark";

/**
 * List row (DESIGN §8.3): leading icon → title + secondary line → trailing
 * meta. At least `row-h`, separated by a hairline. With `onPress` the whole
 * row opens something and shows a chevron.
 */
export function ListRow({
  title,
  secondary,
  detail,
  icon: Icon,
  leading,
  trailing,
  onPress,
  accessibilityLabel = secondary ? `${title}, ${secondary}` : title,
  accessibilityHint,
  first = false,
  selected,
}: {
  title: string;
  secondary?: string | undefined;
  /** The start of the item's text, on one line under the secondary line. */
  detail?: string | undefined;
  icon?: LucideIcon | undefined;
  /** Something other than an icon before the title, e.g. a picture's preview. */
  leading?: ReactNode;
  trailing?: ReactNode;
  onPress?: (() => void) | undefined;
  /** Replaces the name read out when the row's trailing part matters, e.g. a count. */
  accessibilityLabel?: string | undefined;
  accessibilityHint?: string | undefined;
  /** The first row of a list has no top hairline. */
  first?: boolean;
  /** Its item is open beside the list (tablets); left out where a row never is. */
  selected?: boolean;
}) {
  const { colors } = useTheme();
  const content = (
    <>
      {selected ? <OpenMark /> : null}
      {Icon ? <Icon size={size.iconLg} color={colors.inkMuted} /> : null}
      {leading}
      <View style={styles.main}>
        <AppText strong numberOfLines={2}>
          {title}
        </AppText>
        {secondary ? (
          <AppText variant="small" tone="inkMuted" numberOfLines={2}>
            {secondary}
          </AppText>
        ) : null}
        {detail ? (
          <AppText variant="small" tone="inkMuted" numberOfLines={1}>
            {detail}
          </AppText>
        ) : null}
      </View>
      {trailing}
      {onPress ? <ChevronRight size={size.iconLg} color={colors.inkMuted} /> : null}
    </>
  );
  const rowStyle = [
    styles.row,
    !first && { borderTopWidth: size.border, borderTopColor: colors.line },
  ];
  if (!onPress) return <View style={rowStyle}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={selected === undefined ? undefined : { selected }}
      android_ripple={{ color: colors.surfaceSunken }}
      style={rowStyle}
      onPress={onPress}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: size.rowH,
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingVertical: space[2],
  },
  main: { flex: 1, gap: space[1] },
});
