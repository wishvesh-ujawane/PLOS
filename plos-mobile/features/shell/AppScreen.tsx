import { router } from "expo-router";
import { useState, type ReactNode } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { AppBar } from "~/components/layout/AppBar";
import { PageBanner } from "~/components/layout/PageBanner";
import { Button } from "~/components/ui/Button";
import { coveredByKeyboard, useKeyboardTop } from "~/components/ui/use-keyboard";
import { SyncChip } from "~/features/sync/SyncChip";
import { useSyncStatus } from "~/lib/sync/provider";
import { space, useTheme } from "~/lib/theme";
import { pageBanner } from "./banner";
import { useRefresh } from "./use-refresh";

/** On a wide window (a tablet) content stays at reading width, centred. */
const CONTENT_MAX = 720;

/**
 * A signed-in screen: the app bar (with the waiting-changes chip), the one page
 * banner that applies, then the content, which stays clear of the keyboard and
 * refreshes when pulled down. Detail screens get a back arrow.
 */
export function AppScreen({
  title,
  detail = false,
  scroll = true,
  children,
}: {
  title: string;
  /** Off for screens that lay themselves out (Chat: the list and the composer). */
  scroll?: boolean;
  /** Shows the back arrow (DESIGN Â§7.3). */
  detail?: boolean;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const banner = pageBanner(useSyncStatus());
  const { refreshing, refresh } = useRefresh();
  const [height, setHeight] = useState(0);
  // A detail screen already keeps clear of the bottom inset, which the keyboard covers too.
  const covered = coveredByKeyboard(height, useKeyboardTop()) - (detail ? insets.bottom : 0);
  return (
    <SafeAreaView
      // Tab screens sit above the tab bar, which keeps clear of the bottom inset itself.
      edges={detail ? ["top", "left", "right", "bottom"] : ["top", "left", "right"]}
      style={[styles.fill, { backgroundColor: colors.bg }]}
      onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
    >
      <AppBar
        title={title}
        onBack={detail ? () => router.back() : undefined}
        action={<SyncChip />}
      />
      {banner ? (
        <PageBanner
          tone={banner.kind === "offline" ? "neutral" : "attention"}
          message={banner.message}
          action={
            banner.kind === "issues" ? (
              <Button
                label="Review"
                variant="ghost"
                onPress={() => router.push("/settings/sync-issues")}
              />
            ) : null
          }
        />
      ) : null}
      <View style={[styles.fill, { paddingBottom: Math.max(0, covered) }]}>
        {scroll ? (
          <ScrollView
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
            <View style={[styles.width, styles.column]}>{children}</View>
          </ScrollView>
        ) : (
          <View style={[styles.width, styles.fill]}>{children}</View>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: space[4] },
  width: { width: "100%", maxWidth: CONTENT_MAX, alignSelf: "center" },
  column: { gap: space[5] },
});
