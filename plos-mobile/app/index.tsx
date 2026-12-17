import { StyleSheet, Text, View } from "react-native";
import { build } from "~/lib/build";
import { colors, text } from "~/lib/theme/tokens";

/** Start screen: the product name and the installed version (DESIGN §17.5). */
export default function StartScreen() {
  return (
    <View style={styles.screen}>
      <Text accessibilityRole="header" style={styles.name}>
        PLOS
      </Text>
      <Text style={styles.version}>
        Version {build.versionName} (build {build.versionCode})
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.dark.bg,
  },
  name: { ...text.page, color: colors.dark.ink, fontWeight: "600" },
  version: { ...text.small, color: colors.dark.inkMuted },
});
