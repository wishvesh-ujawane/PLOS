import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { colors } from "~/lib/theme/tokens";

/** Root layout. The app is dark by default (DESIGN DD1). */
export default function RootLayout() {
  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.dark.bg } }}
      />
    </>
  );
}
