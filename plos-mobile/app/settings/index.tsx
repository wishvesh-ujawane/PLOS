import { router, type Href } from "expo-router";
import { Download, Info, RefreshCw, User, type LucideIcon } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { ListRow } from "~/components/ui/ListRow";
import { Notice } from "~/components/ui/Notice";
import { signOut, useAuthState } from "~/features/auth/use-auth";
import { AppLockSetting, WidgetTitlesSetting } from "~/features/lock/AppLock";
import { AppScreen } from "~/features/shell/AppScreen";
import { SETTINGS_SECTIONS, type SettingsSectionKey } from "~/features/settings/sections";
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

type Row = { title: string; description: string; icon: LucideIcon; href: Href };

const section = (key: SettingsSectionKey): Row => ({
  ...SETTINGS_SECTIONS[key],
  href: `/settings/${key}`,
});

/** The groups and order of the web's Settings page (DESIGN §14.13). */
const GROUPS: readonly { title: string; rows: Row[] }[] = [
  {
    title: "Personal setup",
    rows: [
      {
        title: "About me",
        description: "What PLOS knows about you, your notes and life events.",
        icon: User,
        href: "/profile",
      },
      section("routine"),
      section("pillars"),
    ],
  },
  { title: "AI & memory", rows: [section("memory"), section("ai"), section("ai-usage")] },
  {
    title: "Workspace",
    rows: [
      section("connections"),
      {
        title: "Imports & mappings",
        description: "Finance Clarity imports and your category mappings.",
        icon: Download,
        href: "/finance/import",
      },
      section("diagnostics"),
      section("metrics"),
    ],
  },
  { title: "Preferences", rows: [section("notifications")] },
];

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <AppText variant="heading" strong accessibilityRole="header">
        {title}
      </AppText>
      <View>{children}</View>
    </Card>
  );
}

/**
 * Settings (DESIGN §14.13, §17.9): the web's groups, then **This phone** (Sync,
 * App lock and About) and the account.
 */ export default function SettingsScreen() {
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
      {GROUPS.map((group) => (
        <Group key={group.title} title={group.title}>
          {group.rows.map((row, index) => (
            <ListRow
              key={row.title}
              first={index === 0}
              title={row.title}
              secondary={row.description}
              icon={row.icon}
              onPress={() => router.push(row.href)}
            />
          ))}
        </Group>
      ))}
      <Group title="This phone">
        <ListRow
          first
          title="Sync"
          secondary={syncSummary(sync)}
          icon={RefreshCw}
          onPress={() => router.push("/settings/sync")}
        />
        <AppLockSetting />
        <WidgetTitlesSetting />
        <ListRow
          title="About"
          secondary={`Version ${build.versionName}`}
          icon={Info}
          onPress={() => router.push("/settings/about")}
        />
      </Group>
      <Card>
        <AppText variant="heading" strong accessibilityRole="header">
          Account
        </AppText>
        <View style={styles.account}>
          <AppText variant="eyebrow" tone="inkMuted">
            SIGNED IN AS
          </AppText>
          <AppText strong>{state.user.email}</AppText>
        </View>
        {failed ? <Notice tone="danger">{SIGN_OUT_FAILED}</Notice> : null}
        <Button label="Sign out" variant="secondary" loading={busy} onPress={onSignOut} />
        <ListRow
          first
          title={SETTINGS_SECTIONS.data.title}
          secondary={SETTINGS_SECTIONS.data.description}
          icon={SETTINGS_SECTIONS.data.icon}
          onPress={() => router.push("/settings/data")}
        />
      </Card>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  account: { gap: space[1] },
});
