import { useState } from "react";
import { Alert, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { Notice } from "~/components/ui/Notice";
import { signOut, useAuthState } from "~/features/auth/use-auth";
import { signOutWarning, syncSummary } from "~/features/sync/summary";
import { build } from "~/lib/build";
import { useSyncActions, useSyncStatus } from "~/lib/sync/provider";
import { space, useTheme } from "~/lib/theme";

const SIGN_OUT_FAILED = "Couldn't sign out. Try again.";

/** DESIGN §17.2: a confirmation, because waiting changes are lost on sign-out. */
function confirmSignOut(warning: string): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      "Sign out?",
      warning,
      [
        { text: "Stay signed in", style: "cancel", onPress: () => resolve(false) },
        { text: "Sign out anyway", style: "destructive", onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

/**
 * Signed-in start screen until the Board is built (docs/MOBILE-APP-PLAN.md M3):
 * who is signed in, sync status (DESIGN §17.2), the version (§17.5) and Sign out.
 */
export default function StartScreen() {
  const { colors } = useTheme();
  const state = useAuthState();
  const sync = useSyncStatus();
  const { syncNow } = useSyncActions();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (state.status !== "signedIn") return null;

  async function onSignOut() {
    const warning = signOutWarning(sync.waiting);
    if (warning && !(await confirmSignOut(warning))) return;
    setBusy(true);
    setFailed(false);
    try {
      await signOut();
    } catch {
      // The Keystore refused the erase; the owner is still signed in and can retry.
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <AppText variant="page" strong accessibilityRole="header">
          PLOS
        </AppText>
        <Card>
          <AppText variant="heading" strong accessibilityRole="header">
            Sync
          </AppText>
          <AppText tone="inkMuted" accessibilityLiveRegion="polite">
            {syncSummary(sync)}
          </AppText>
          {sync.issues > 0 ? (
            <Notice tone="attention">
              {`${sync.issues} ${sync.issues === 1 ? "change needs" : "changes need"} your attention.`}
            </Notice>
          ) : null}
          <Button
            label="Sync now"
            loading={sync.sending}
            disabled={!sync.online}
            accessibilityHint={sync.online ? undefined : "Needs a connection"}
            onPress={() => void syncNow()}
          />
        </Card>
        <Card>
          <View>
            <AppText variant="eyebrow" tone="inkMuted">
              SIGNED IN AS
            </AppText>
            <AppText strong>{state.user.email}</AppText>
          </View>
          <AppText variant="small" tone="inkMuted">
            Version {build.versionName} (build {build.versionCode})
          </AppText>
          {failed ? <Notice tone="danger">{SIGN_OUT_FAILED}</Notice> : null}
          <Button label="Sign out" variant="secondary" loading={busy} onPress={onSignOut} />
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: space[4], gap: space[5] },
});
