import { useFocusEffect } from "expo-router";
import { X } from "lucide-react-native";
import { useCallback, useEffect, useRef, type ReactNode, type Ref } from "react";
import { BackHandler, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { AppText, type TextHandle } from "~/components/ui/AppText";
import { EmptyState } from "~/components/ui/EmptyState";
import { focusForReader } from "~/components/ui/focus";
import { IconButton } from "~/components/ui/IconButton";
import { Sheet } from "~/components/ui/Sheet";
import { layout, size, space, useTheme } from "~/lib/theme";
import { RefreshScroll, type ScrollHandle } from "./RefreshScroll";

/** Whether the window has room for an item beside its list, or for two columns. */
export function useTwoPanes(): boolean {
  return useWindowDimensions().width >= layout.tablet;
}

/**
 * A list with its open item (DESIGN §12): beside it from 700 dp, and below that the
 * list alone, as on a phone. The tree is the same at every width, so turning a tablet
 * or resizing a split screen keeps the open item and everything typed in it.
 */
export function SplitView({
  list,
  scrollRef,
  children,
}: {
  list: ReactNode;
  scrollRef?: Ref<ScrollHandle>;
  /** The open item: a component that shows itself with `SplitDetail`. */
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const wide = useTwoPanes();
  const listWidth = Math.min(Math.max(width * layout.listShare, layout.listMin), layout.listMax);
  return (
    <View style={styles.panes}>
      <View
        style={
          wide ? [styles.list, { width: listWidth, borderRightColor: colors.line }] : styles.fill
        }
      >
        <RefreshScroll scrollRef={scrollRef}>{list}</RefreshScroll>
      </View>
      {children}
    </View>
  );
}

/**
 * The open item: a pane beside the list, or a sheet over it where there is no room.
 * Keep what's typed in the component that renders this, not inside `children`: they
 * are drawn anew when the window crosses 700 dp.
 */
export function SplitDetail({
  itemId,
  title,
  nothing,
  onClose,
  footer,
  children,
}: {
  /** null when no item is open. */
  itemId: string | null;
  title: string;
  /** What the pane says when no item is open. */
  nothing: { title: string; explanation: string };
  onClose: () => void;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const wide = useTwoPanes();
  if (!wide) {
    return (
      <Sheet open={itemId !== null} title={title} onClose={onClose} footer={footer}>
        {children}
      </Sheet>
    );
  }
  if (itemId === null) {
    return (
      <View style={styles.nothing}>
        <EmptyState {...nothing} />
      </View>
    );
  }
  return (
    <DetailPane key={itemId} title={title} onClose={onClose} footer={footer}>
      {children}
    </DetailPane>
  );
}

function DetailPane({
  title,
  onClose,
  footer,
  children,
}: {
  title: string;
  onClose: () => void;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const heading = useRef<TextHandle>(null);
  // TalkBack goes to what was just opened (DESIGN §11.3); back in the list, the row is still there.
  useEffect(() => {
    focusForReader(heading.current);
  }, []);
  // Android Back closes the open item before it leaves the screen (DESIGN §17.1).
  useFocusEffect(
    useCallback(() => {
      const back = BackHandler.addEventListener("hardwareBackPress", () => {
        onClose();
        return true;
      });
      return () => back.remove();
    }, [onClose]),
  );
  return (
    <View style={[styles.fill, { backgroundColor: colors.surface }]}>
      <View style={[styles.head, { borderBottomColor: colors.line }]}>
        <AppText
          ref={heading}
          variant="heading"
          strong
          numberOfLines={2}
          accessibilityRole="header"
          style={styles.fill}
        >
          {title}
        </AppText>
        <IconButton icon={X} label="Close details" onPress={onClose} />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
        <View style={styles.column}>{children}</View>
      </ScrollView>
      {footer ? (
        <View style={[styles.foot, { borderTopColor: colors.line }]}>
          <View style={styles.footColumn}>{footer}</View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panes: { flex: 1, flexDirection: "row" },
  fill: { flex: 1 },
  list: { borderRightWidth: size.border },
  nothing: { flex: 1, alignItems: "center", justifyContent: "center", padding: space[5] },
  head: {
    minHeight: size.barH,
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingLeft: space[4],
    paddingRight: space[2],
    borderBottomWidth: size.border,
  },
  body: { padding: space[4] },
  column: { width: "100%", maxWidth: layout.readingMax, alignSelf: "center", gap: space[4] },
  foot: { paddingHorizontal: space[4], paddingVertical: space[3], borderTopWidth: size.border },
  footColumn: {
    width: "100%",
    maxWidth: layout.readingMax,
    alignSelf: "center",
    gap: space[2],
  },
});
