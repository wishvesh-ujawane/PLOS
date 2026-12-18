import { CircleX } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import { size, space, text, useTheme } from "~/lib/theme";
import { AppText } from "./AppText";
import { Button } from "./Button";

/**
 * Error state for one region (DESIGN §8.19): what happened, whether data is
 * safe, what to do, and "Try again". Other regions keep working.
 */
export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { colors } = useTheme();
  return (
    <View accessibilityRole="alert" style={styles.region}>
      <View style={styles.message}>
        <CircleX size={size.iconLg} color={colors.danger} style={styles.icon} />
        <AppText style={styles.text}>{message}</AppText>
      </View>
      <Button label="Try again" variant="secondary" onPress={onRetry} />
    </View>
  );
}

const styles = StyleSheet.create({
  region: { gap: space[3], paddingVertical: space[2] },
  message: { flexDirection: "row", gap: space[2] },
  icon: { marginTop: (text.body.lineHeight - size.iconLg) / 2 },
  text: { flex: 1 },
});
