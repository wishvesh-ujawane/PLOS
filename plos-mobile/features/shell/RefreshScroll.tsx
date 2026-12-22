import type { ComponentRef, ReactNode, Ref } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { layout, space, useTheme } from "~/lib/theme";
import { useRefresh } from "./use-refresh";

export type ScrollHandle = ComponentRef<typeof ScrollView>;

/** A screen's scrolling content, centred within `maxWidth`. Pulling down refreshes. */
export function RefreshScroll({
  maxWidth = layout.readingMax,
  scrollRef,
  children,
}: {
  maxWidth?: number;
  scrollRef?: Ref<ScrollHandle>;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const { refreshing, refresh } = useRefresh();
  return (
    <ScrollView
      ref={scrollRef}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          colors={[colors.accent]}
          progressBackgroundColor={colors.surface}
          onRefresh={() => void refresh()}
        />
      }
    >
      <View style={[styles.column, { maxWidth }]}>{children}</View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: space[4] },
  column: { width: "100%", alignSelf: "center", gap: space[5] },
});
