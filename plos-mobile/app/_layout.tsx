import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { useAuthState } from "~/features/auth/use-auth";
import { services } from "~/lib/services";
import { ThemeContext, space, themeFor, themeNamed, useTheme } from "~/lib/theme";

/** Shown instead of the app when the build has no server address (lib/services.ts). */
function NotSetUp() {
  const { colors } = useTheme();
  return (
    <View style={[styles.centre, { backgroundColor: colors.bg }]}>
      <AppText variant="heading" strong accessibilityRole="header">
        This version of PLOS isn&apos;t set up
      </AppText>
      <AppText tone="inkMuted" style={styles.centreText}>
        Install the latest version to continue.
      </AppText>
    </View>
  );
}

/** Signed-out visitors see only sign-in; the app's screens need a session (FR-MOB-07). */
function App() {
  const state = useAuthState();
  useEffect(() => {
    void services?.auth.load();
  }, []);

  const signedIn = state.status === "signedIn";
  const theme = themeNamed(themeFor(signedIn ? state.user.theme : undefined));
  return (
    <ThemeContext.Provider value={theme}>
      <StatusBar style={theme.name === "dark" ? "light" : "dark"} />
      {state.status === "loading" ? (
        // The Keystore answers in a few milliseconds; a blank canvas avoids a flash of sign-in.
        <View style={[styles.centre, { backgroundColor: theme.colors.bg }]} />
      ) : (
        <Stack
          screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.colors.bg } }}
        >
          <Stack.Protected guard={signedIn}>
            <Stack.Screen name="index" />
          </Stack.Protected>
          <Stack.Protected guard={!signedIn}>
            <Stack.Screen name="sign-in" />
          </Stack.Protected>
        </Stack>
      )}
    </ThemeContext.Provider>
  );
}

export default function RootLayout() {
  return services ? <App /> : <NotSetUp />;
}

const styles = StyleSheet.create({
  centre: { flex: 1, alignItems: "center", justifyContent: "center", padding: space[5] },
  centreText: { textAlign: "center", marginTop: space[2] },
});
