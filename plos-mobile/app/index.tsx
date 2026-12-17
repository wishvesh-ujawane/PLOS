import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { Notice } from "~/components/ui/Notice";
import { signOut, useAuthState } from "~/features/auth/use-auth";
import { build } from "~/lib/build";
import { space, useTheme } from "~/lib/theme";

const SIGN_OUT_FAILED = "Couldn't sign out. Try again.";

/**
 * Signed-in start screen until the Board is built (docs/MOBILE-APP-PLAN.md M3):
 * who is signed in, the installed version (DESIGN §17.5) and Sign out.
 */
export default function StartScreen() {
  const { colors } = useTheme();
  const state = useAuthState();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (state.status !== "signedIn") return null;

  async function onSignOut() {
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
      <View style={styles.content}>
        <AppText variant="page" strong accessibilityRole="header">
          PLOS
        </AppText>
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
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: space[4], gap: space[5] },
});
