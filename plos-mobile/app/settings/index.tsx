import { router } from "expo-router";
import { Info, RefreshCw } from "lucide-react-native";
import { useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { ListRow } from "~/components/ui/ListRow";
import { Notice } from "~/components/ui/Notice";
import { signOut, useAuthState } from "~/features/auth/use-auth";
import { AppScreen } from "~/features/shell/AppScreen";
import { signOutWarning, syncSummary } from "~/features/sync/summary";
import { build } from "~/lib/build";
import { useSyncStatus } from "~/lib/sync/provider";
import { space } from "~/lib/theme";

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
 * Settings (DESIGN §14.13, §17.9). On the phone so far: the **This phone**
 * group (Sync and About; App lock arrives with M7) and the account. The other
 * sections arrive with M5 (docs/MOBILE-APP-PLAN.md).
 */
export default function SettingsScreen() {
  const state = useAuthState();
  const sync = useSyncStatus();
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
    <AppScreen title="Settings" detail>
      <Card>
        <AppText variant="heading" strong accessibilityRole="header">
          This phone
        </AppText>
        <View>
          <ListRow
            first
            title="Sync"
            secondary={syncSummary(sync)}
            icon={RefreshCw}
            onPress={() => router.push("/settings/sync")}
          />
          <ListRow
            title="About"
            secondary={`Version ${build.versionName}`}
            icon={Info}
            onPress={() => router.push("/settings/about")}
          />
        </View>
      </Card>
      <Card>
        <View style={styles.account}>
          <AppText variant="eyebrow" tone="inkMuted">
            SIGNED IN AS
          </AppText>
          <AppText strong>{state.user.email}</AppText>
        </View>
        {failed ? <Notice tone="danger">{SIGN_OUT_FAILED}</Notice> : null}
        <Button label="Sign out" variant="secondary" loading={busy} onPress={onSignOut} />
      </Card>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  account: { gap: space[1] },
});
