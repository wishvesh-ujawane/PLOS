import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { useAuthState } from "~/features/auth/use-auth";
import { UpdateProvider } from "~/features/updates/UpdateProvider";
import { UpdateRequiredScreen } from "~/features/updates/UpdateRequiredScreen";
import { services, type Services } from "~/lib/services";
import { SignedInProviders } from "~/lib/sync/provider";
import { ThemeContext, space, themeFor, themeNamed, useTheme, type Theme } from "~/lib/theme";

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

function Blank({ theme }: { theme: Theme }) {
  return <View style={[styles.centre, { backgroundColor: theme.colors.bg }]} />;
}

function SavedDataFailed({ theme, retry }: { theme: Theme; retry: () => void }) {
  return (
    <View style={[styles.centre, { backgroundColor: theme.colors.bg }]}>
      <AppText variant="heading" strong accessibilityRole="header">
        Your saved data couldn&apos;t be opened
      </AppText>
      <AppText tone="inkMuted" style={styles.centreText}>
        Nothing was lost on the server. Try again.
      </AppText>
      <View style={styles.centreAction}>
        <Button label="Try again" onPress={retry} />
      </View>
    </View>
  );
}

/** Signed-out visitors see only sign-in; the app's screens need a session (FR-MOB-07). */
function App({ s }: { s: Services }) {
  const state = useAuthState();
  useEffect(() => {
    void s.auth.load();
  }, [s]);
  // Stable callbacks, so the sync engine isn't rebuilt on every render.
  const api = useMemo(() => () => s.api, [s]);
  const sessionEnded = useMemo(() => () => s.auth.sessionEnded(), [s]);
  const upgradeRequired = useMemo(() => () => s.upgradeRequired.set(), [s]);
  const upgrade = useSyncExternalStore(s.upgradeRequired.subscribe, s.upgradeRequired.get);

  const signedIn = state.status === "signedIn";
  const theme = themeNamed(themeFor(signedIn ? state.user.theme : undefined));
  const stack = (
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
  );

  return (
    <ThemeContext.Provider value={theme}>
      <StatusBar style={theme.name === "dark" ? "light" : "dark"} />
      {state.status === "loading" ? (
        // The Keystore answers in a few milliseconds; a blank canvas avoids a flash of sign-in.
        <Blank theme={theme} />
      ) : signedIn ? (
        <SignedInProviders
          ownerId={state.user.id}
          api={api}
          onSignedOut={sessionEnded}
          onUpgradeRequired={upgradeRequired}
          loading={<Blank theme={theme} />}
          failed={(retry) => <SavedDataFailed theme={theme} retry={retry} />}
        >
          <UpdateProvider api={api}>
            {upgrade.required && !upgrade.hidden ? (
              // FR-MOB-09: the server refused this version; saved data stays one tap away.
              <UpdateRequiredScreen onViewSavedData={s.upgradeRequired.hide} />
            ) : (
              stack
            )}
          </UpdateProvider>
        </SignedInProviders>
      ) : (
        stack
      )}
    </ThemeContext.Provider>
  );
}

export default function RootLayout() {
  return services ? <App s={services} /> : <NotSetUp />;
}

const styles = StyleSheet.create({
  centre: { flex: 1, alignItems: "center", justifyContent: "center", padding: space[5] },
  centreText: { textAlign: "center", marginTop: space[2] },
  centreAction: { marginTop: space[4] },
});
