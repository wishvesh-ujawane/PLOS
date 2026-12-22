import { StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Notice } from "~/components/ui/Notice";
import { size, space, useTheme } from "~/lib/theme";
import { UpdatePanel } from "./UpdatePanel";
import { useUpdate } from "./UpdateProvider";

/**
 * "Update required" (DESIGN §17.5): the server no longer serves this version.
 * Saved data stays readable and changes keep waiting until the update.
 */
export function UpdateRequiredScreen({ onViewSavedData }: { onViewSavedData: () => void }) {
  const { colors } = useTheme();
  const { newest, checking, checked, checkNow } = useUpdate();

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg }]}>
      <View style={styles.column}>
        <AppText variant="title" strong accessibilityRole="header">
          Update PLOS to keep syncing.
        </AppText>
        <AppText tone="inkMuted">
          Your saved data is still here, and your changes will be sent after the update.
        </AppText>
        {newest ? (
          <UpdatePanel />
        ) : (
          <>
            {checked === "unknown" ? (
              <Notice tone="attention">Couldn&apos;t find the update. Try again.</Notice>
            ) : null}
            <Button label="Find the update" loading={checking} onPress={() => void checkNow()} />
          </>
        )}
        <Button label="View saved data" variant="ghost" onPress={onViewSavedData} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: "center" },
  column: {
    alignSelf: "center",
    width: "100%",
    maxWidth: size.authCardMax,
    padding: space[5],
    gap: space[4],
  },
});
