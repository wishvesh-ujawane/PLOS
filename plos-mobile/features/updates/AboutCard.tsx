import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { build } from "~/lib/build";
import { space } from "~/lib/theme";
import { UpdatePanel } from "./UpdatePanel";
import { useUpdate } from "./UpdateProvider";

/**
 * Settings → This phone → About (DESIGN §17.5): the installed version, "Check
 * for updates" and its result, and what's new in the newer build. Until the
 * Settings screen exists it sits on the start screen.
 */
export function AboutCard() {
  const { checking, checked, newest, download, checkNow } = useUpdate();
  const result =
    checked === "upToDate"
      ? "You're up to date."
      : checked === "available" && newest
        ? `Version ${newest.versionName} is available.`
        : checked === "unknown"
          ? "Couldn't check for updates."
          : null;

  return (
    <Card>
      <AppText variant="heading" strong accessibilityRole="header">
        About
      </AppText>
      <AppText>{`Version ${build.versionName} (build ${build.versionCode})`}</AppText>
      {download.status === "idle" ? (
        <Button
          label="Check for updates"
          variant="secondary"
          loading={checking}
          onPress={() => void checkNow()}
        />
      ) : null}
      {result ? (
        <AppText tone="inkMuted" accessibilityLiveRegion="polite">
          {result}
        </AppText>
      ) : null}
      {newest ? (
        <View style={styles.whatsNew}>
          <UpdatePanel />
          {newest.notes ? (
            <>
              <AppText variant="small" strong>
                What&apos;s new
              </AppText>
              {/* Plain text only: release notes are never rendered as markup. */}
              <AppText variant="small" tone="inkMuted">
                {newest.notes}
              </AppText>
            </>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  whatsNew: { gap: space[2] },
});
