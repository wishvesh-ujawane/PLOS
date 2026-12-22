import { StyleSheet, View, type ViewProps } from "react-native";
import { radius, size, space, useTheme } from "~/lib/theme";

/** Card (DESIGN §8.2): `surface`, a hairline, `radius-lg`, no shadow. Cards never nest. */
export function Card({ style, ...props }: ViewProps) {
  const { colors } = useTheme();
  return (
    <View
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }, style]}
      {...props}
    />
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: size.border, borderRadius: radius.lg, padding: space[4], gap: space[4] },
});
