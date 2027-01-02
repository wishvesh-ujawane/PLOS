import { Stack, type ErrorBoundaryProps } from "expo-router";
import { ShareIntentProvider } from "expo-share-intent";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { ErrorState } from "~/components/ui/ErrorState";
import { ToastProvider, useToast } from "~/components/ui/Toast";
import { useAuthState } from "~/features/auth/use-auth";
import { AppLockGate } from "~/features/lock/AppLock";
import { PhoneNotifications } from "~/features/notifications/PhoneNotifications";
import { ShareHandler } from "~/features/share/ShareHandler";
import { shortLabel } from "~/features/sync/issues";
import { UpdateProvider } from "~/features/updates/UpdateProvider";
import { UpdateRequiredScreen } from "~/features/updates/UpdateRequiredScreen";
import type { ApiClient } from "~/lib/api/client";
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

/** The signed-in app: saved data, the queue and updates (ARCHITECTURE §19.5, §19.8). */
function SignedInApp({
  ownerId,
  s,
  api,
  theme,
  children,
}: {
  ownerId: string;
  s: Services;
  api: () => ApiClient;
  theme: Theme;
  children: ReactNode;
}) {
  const toast = useToast();
  // Stable callbacks, so the sync engine isn't rebuilt on every render.
  const sessionEnded = useMemo(() => () => s.auth.sessionEnded(), [s]);
  const upgradeRequired = useMemo(() => () => s.upgradeRequired.set(), [s]);
  // ARCHITECTURE §19.5: a change whose item was deleted elsewhere is dropped with a notice.
  const dropped = useCallback(
    (label: string) => toast(`Not sent: "${shortLabel(label)}" was deleted elsewhere.`),
    [toast],
  );
  const savedDataReset = useCallback(
    () =>
      toast(
        "This phone's saved copy had to be replaced. Changes that hadn't been sent from it are gone; everything on the server is safe.",
      ),
    [toast],
  );
  return (
    <SignedInProviders
      ownerId={ownerId}
      api={api}
      onSignedOut={sessionEnded}
      onUpgradeRequired={upgradeRequired}
      onDropped={dropped}
      onSavedDataReset={savedDataReset}
      loading={<Blank theme={theme} />}
      failed={(retry) => <SavedDataFailed theme={theme} retry={retry} />}
    >
      <AppLockGate>
        <UpdateProvider api={api}>
          {children}
          {/* After the screens, so a tapped notification or a share can navigate once they exist. */}
          <PhoneNotifications />
          <ShareHandler />
        </UpdateProvider>
      </AppLockGate>
    </SignedInProviders>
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
  const upgrade = useSyncExternalStore(s.upgradeRequired.subscribe, s.upgradeRequired.get);

  const signedIn = state.status === "signedIn";
  const theme = themeNamed(themeFor(signedIn ? state.user.theme : undefined));
  const stack = (
    <Stack
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.colors.bg } }}
    >
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="index" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="search" />
        <Stack.Screen name="settings/index" />
        <Stack.Screen name="settings/sync" />
        <Stack.Screen name="settings/sync-issues" />
        <Stack.Screen name="settings/about" />
        <Stack.Screen name="settings/[section]" />
        <Stack.Screen name="profile" />
        <Stack.Screen name="onboarding" />
        <Stack.Screen name="inbox" />
        <Stack.Screen name="journal" />
        <Stack.Screen name="library" />
        <Stack.Screen name="approvals" />
        <Stack.Screen name="habits" />
        <Stack.Screen name="planning" />
        <Stack.Screen name="today" />
        <Stack.Screen name="projects/index" />
        <Stack.Screen name="projects/[id]" />
        <Stack.Screen name="goals" />
        <Stack.Screen name="health" />
        <Stack.Screen name="finance/index" />
        <Stack.Screen name="finance/import" />
        <Stack.Screen name="relations/index" />
        <Stack.Screen name="relations/[id]" />
        <Stack.Screen name="businesses/index" />
        <Stack.Screen name="businesses/[id]" />
        <Stack.Screen name="learning" />
        <Stack.Screen name="pillars/[slug]" />
        <Stack.Screen name="reviews/index" />
        <Stack.Screen name="reviews/[id]" />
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
        <ToastProvider>
          <SignedInApp ownerId={state.user.id} s={s} api={api} theme={theme}>
            {upgrade.required && !upgrade.hidden ? (
              // FR-MOB-09: the server refused this version; saved data stays one tap away.
              <UpdateRequiredScreen onViewSavedData={s.upgradeRequired.hide} />
            ) : (
              stack
            )}
          </SignedInApp>
        </ToastProvider>
      ) : (
        stack
      )}
    </ThemeContext.Provider>
  );
}

/**
 * A screen that failed to draw (AGENTS §10, DESIGN §8.19). Expo Router shows
 * this in place of the app; saved data and waiting changes are untouched.
 */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  const { colors } = useTheme();
  return (
    <View style={[styles.centre, { backgroundColor: colors.bg }]}>
      <ErrorState
        message="Something went wrong on this screen. Nothing you saved was lost."
        onRetry={() => void retry()}
      />
    </View>
  );
}

export default function RootLayout() {
  return (
    // First, so a share that opened the app is kept until it's signed in and unlocked (DESIGN §17.7).
    <ShareIntentProvider>{services ? <App s={services} /> : <NotSetUp />}</ShareIntentProvider>
  );
}

const styles = StyleSheet.create({
  centre: { flex: 1, alignItems: "center", justifyContent: "center", padding: space[5] },
  centreText: { textAlign: "center", marginTop: space[2] },
  centreAction: { marginTop: space[4] },
});
