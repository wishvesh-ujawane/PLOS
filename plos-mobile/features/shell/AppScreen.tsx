import { router } from "expo-router";
import type { ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppBar } from "~/components/layout/AppBar";
import { PageBanner } from "~/components/layout/PageBanner";
import { Button } from "~/components/ui/Button";
import { SyncChip } from "~/features/sync/SyncChip";
import { useSyncStatus } from "~/lib/sync/provider";
import { space, useTheme } from "~/lib/theme";
import { pageBanner } from "./banner";

/**
 * A signed-in screen: the app bar (with the waiting-changes chip), the one page
 * banner that applies, then the content. Detail screens get a back arrow.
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
  /** Shows the back arrow (DESIGN §7.3). */
  detail?: boolean;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const banner = pageBanner(useSyncStatus());
  return (
    <SafeAreaView
      // Tab screens sit above the tab bar, which keeps clear of the bottom inset itself.
      edges={detail ? ["top", "left", "right", "bottom"] : ["top", "left", "right"]}
      style={[styles.screen, { backgroundColor: colors.bg }]}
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
      {scroll ? (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          <View style={styles.column}>{children}</View>
        </ScrollView>
      ) : (
        <View style={styles.fill}>{children}</View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: space[4] },
  column: { gap: space[5] },
  fill: { flex: 1 },
});
