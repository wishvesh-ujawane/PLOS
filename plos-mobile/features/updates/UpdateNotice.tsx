import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { radius, space, useTheme } from "~/lib/theme";
import { UpdatePanel } from "./UpdatePanel";
import { useUpdate } from "./UpdateProvider";

/**
 * The Board's update notice (DESIGN §17.5): "Version X is available." with
 * Update and Later. Later hides it until a newer version exists. It stays while
 * a download runs, so its progress stays visible.
 */
export function UpdateNotice() {
  const { colors } = useTheme();
  const { offer, newest, download, later } = useUpdate();
  const busy = download.status !== "idle";
  if (offer.kind !== "available" && !(busy && newest)) return null;
  const name = offer.kind === "available" ? offer.release.versionName : newest?.versionName;

  return (
    <View
      accessibilityRole="summary"
      style={[styles.notice, { backgroundColor: colors.accentSoft }]}
    >
      <AppText strong>{`Version ${name} is available.`}</AppText>
      {busy ? (
        <UpdatePanel />
      ) : (
        <View style={styles.row}>
          <UpdatePanel />
          <Button label="Later" variant="ghost" onPress={() => void later()} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  notice: { borderRadius: radius.md, padding: space[3], gap: space[3] },
  row: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
});
