import { router } from "expo-router";
import { Search } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { AppBar } from "~/components/layout/AppBar";
import { PageBanner } from "~/components/layout/PageBanner";
import { Button } from "~/components/ui/Button";
import { IconButton } from "~/components/ui/IconButton";
import { coveredByKeyboard, useKeyboardTop } from "~/components/ui/use-keyboard";
import { SyncChip } from "~/features/sync/SyncChip";
import { useSyncStatus } from "~/lib/sync/provider";
import { layout, useTheme } from "~/lib/theme";
import { pageBanner } from "./banner";
import { RefreshScroll } from "./RefreshScroll";

/**
 * A signed-in screen: the app bar (with the waiting-changes chip), the one page
 * banner that applies, then the content, which stays clear of the keyboard and
 * refreshes when pulled down. Detail screens get a back arrow. On a wide window (a
 * tablet) content stays at reading width, centred, unless the screen is `wide`.
 */
export function AppScreen({
  title,
  detail = false,
  scroll = true,
  wide = false,
  search = false,
  children,
}: {
  title: string;
  /** Puts the search button in the app bar (the Board, DESIGN §17.12). */
  search?: boolean;
  /** Off for screens that lay themselves out (Chat, and lists with a detail beside them). */
  scroll?: boolean;
  /** For screens with more than one column on a tablet (DESIGN §12). */
  wide?: boolean;
  /** Shows the back arrow (DESIGN §7.3). */
  detail?: boolean;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const banner = pageBanner(useSyncStatus());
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
        action={
          <>
            <SyncChip />
            {search ? (
              <IconButton icon={Search} label="Search" onPress={() => router.push("/search")} />
            ) : null}
          </>
        }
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
          <RefreshScroll maxWidth={wide ? layout.contentMax : layout.readingMax}>
            {children}
          </RefreshScroll>
        ) : (
          <View style={[styles.fill, !wide && styles.reading]}>{children}</View>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  reading: { width: "100%", maxWidth: layout.readingMax, alignSelf: "center" },
});
