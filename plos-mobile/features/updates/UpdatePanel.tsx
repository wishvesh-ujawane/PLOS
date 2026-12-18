import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Notice } from "~/components/ui/Notice";
import { Progress } from "~/components/ui/Progress";
import { build } from "~/lib/build";
import { openInstallPermission, openReleasePage } from "~/lib/updates/installer";
import { space } from "~/lib/theme";
import { useUpdate } from "./UpdateProvider";

/** If the browser or settings can't be opened there's nothing more to show: the button stays. */
const ignore = () => undefined;

/**
 * The Update button and everything that follows it (DESIGN §17.5): progress
 * with Cancel, the checksum and download errors, and the one-off Android
 * permission. Shared by the Board notice, About and "Update required".
 */
export function UpdatePanel({ primaryLabel = "Update" }: { primaryLabel?: string }) {
  const { newest, download, update, cancel } = useUpdate();
  const tag = newest
    ? `android-${build.channel === "stage" ? "stage-" : ""}v${newest.versionCode}`
    : null;
  const downloadPage = (
    <Button
      label="Open download page"
      variant="ghost"
      onPress={() => void openReleasePage(tag).catch(ignore)}
    />
  );

  switch (download.status) {
    case "downloading": {
      const percent = download.fraction === null ? null : Math.round(download.fraction * 100);
      return (
        <View style={styles.panel}>
          <Progress
            label="Downloading the update"
            value={download.fraction}
            caption={percent === null ? "Starting the download…" : `${percent}% downloaded`}
          />
          <Button label="Cancel" variant="ghost" onPress={cancel} />
        </View>
      );
    }
    case "verifying":
      return <Progress label="Checking the download" value={1} caption="Checking the download…" />;
    case "installing":
      return (
        <View style={styles.panel}>
          <AppText tone="inkMuted">
            Android will ask you to confirm the update. The first time, it may ask you to allow PLOS
            to install updates; allow it, come back, and tap Update again.
          </AppText>
          <View style={styles.row}>
            <Button label={primaryLabel} onPress={() => void update()} />
            <Button
              label="Open Android settings"
              variant="ghost"
              onPress={() => void openInstallPermission(build.applicationId).catch(ignore)}
            />
          </View>
        </View>
      );
    case "failed":
      return (
        <View style={styles.panel}>
          <Notice tone="danger">
            {download.reason === "checksum"
              ? "The download didn't match the published file, so it was removed. Try again."
              : download.reason === "install"
                ? "Android couldn't open the installer. Download the update from the release page instead."
                : "Couldn't download the update. Try again."}
          </Notice>
          <View style={styles.row}>
            {download.reason === "install" ? null : (
              <Button label="Try again" onPress={() => void update()} />
            )}
            {downloadPage}
          </View>
        </View>
      );
    case "idle":
      return newest ? <Button label={primaryLabel} onPress={() => void update()} /> : null;
    default: {
      const exhaustive: never = download;
      return exhaustive;
    }
  }
}

const styles = StyleSheet.create({
  panel: { gap: space[3] },
  row: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
});
