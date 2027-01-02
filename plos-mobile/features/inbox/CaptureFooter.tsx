import { Alert, View } from "react-native";
import { Button } from "~/components/ui/Button";
import { Progress } from "~/components/ui/Progress";
import { fileCountText } from "./files";
import type { FileRow } from "./use-file-capture";

/** Under the Capture sheet: save, or how the uploads are going (DESIGN §17.7). */
export function CaptureFooter({
  rows,
  saved,
  uploading,
  busy,
  blocked,
  onCapture,
  onClose,
}: {
  rows: readonly FileRow[];
  /** The item is on the server. */
  saved: boolean;
  uploading: boolean;
  busy: boolean;
  /** Why it can't be captured now, if it can't. */
  blocked: string | undefined;
  onCapture: () => void;
  onClose: () => void;
}) {
  if (!saved) {
    return (
      <Button
        label="Capture"
        fill
        loading={busy}
        disabled={blocked !== undefined}
        accessibilityHint={blocked}
        onPress={onCapture}
      />
    );
  }
  if (!uploading) return <Button label="Done" fill onPress={onClose} />;
  const done = rows.filter((row) => row.status === "saved" || row.status === "failed").length;
  const current = rows.findIndex((row) => row.status === "uploading") + 1;
  const caption = `Uploading file ${current} of ${rows.length}`;
  return (
    <>
      <View accessibilityLiveRegion="polite">
        <Progress value={done / rows.length} label="Uploading files" caption={caption} />
      </View>
      <Button label="Close" variant="secondary" fill onPress={onClose} />
    </>
  );
}

/** Closing a saved item with files still not on the server asks first. */
export function confirmLeaveFiles(unsaved: number, uploading: boolean, leave: () => void): void {
  Alert.alert(
    uploading ? "Stop uploading?" : "Close without these files?",
    `The item is saved in your Inbox. ${fileCountText(unsaved)} may not be kept with it.`,
    [
      { text: "Keep open", style: "cancel" },
      { text: "Close", style: "destructive", onPress: leave },
    ],
  );
}
