import { inboxCreateSchema } from "@/lib/validations/inbox";
import { MAX_FILES_PER_ITEM } from "@/lib/validations/attachment";
import { useRef, useState } from "react";
import { Alert } from "react-native";
import { Button } from "~/components/ui/Button";
import { Field } from "~/components/ui/Field";
import { Notice } from "~/components/ui/Notice";
import { Sheet } from "~/components/ui/Sheet";
import { useToast } from "~/components/ui/Toast";
import { ApiError } from "~/lib/api/client";
import { useSyncActions, useSyncStatus } from "~/lib/sync/provider";
import { CaptureFiles } from "./CaptureFiles";
import { CaptureFooter, confirmLeaveFiles } from "./CaptureFooter";
import { fileCountText } from "./files";
import { tooLong } from "./long-note";
import { captureToInbox } from "./offline";
import { useFileCapture, type SharedFiles, type UploadEnd } from "./use-file-capture";

/**
 * Capture (DESIGN §7.3, PRD FR-INB-01, FR-MOB-04): saves to the Inbox for
 * sorting later, up to 100,000 characters, kept as written. Enter starts a new
 * line; Capture saves. Text alone works offline: it waits in the queue and the
 * app bar shows it as waiting until it's sent. With pictures or PDFs it needs a
 * connection (DESIGN §17.7): the item is created first, then each file uploaded.
 * `initial` and `shared` fill it in with what another app shared.
 */
export function CaptureSheet({
  open,
  onClose,
  initial = "",
  shared,
  moreWaiting = false,
}: {
  open: boolean;
  onClose: () => void;
  initial?: string;
  shared?: SharedFiles | undefined;
  /** Another share opens after this one. */
  moreWaiting?: boolean;
}) {
  const { queueChange } = useSyncActions();
  const { online } = useSyncStatus();
  const toast = useToast();
  const files = useFileCapture(shared);
  // The field keeps its own text: sending a very long one back to it at each key is slow.
  const content = useRef(initial);
  const [limit, setLimit] = useState(() => tooLong(initial));
  const [error, setError] = useState<string | undefined>();
  const [failed, setFailed] = useState<string | null>(null);
  const [queueing, setQueueing] = useState(false);
  const busy = queueing || files.creating;
  const needsConnection = files.rows.length > 0 && !files.saved && !online;

  const close = () => {
    content.current = initial;
    setLimit(tooLong(initial));
    setError(undefined);
    setFailed(null);
    files.clear();
    onClose();
  };

  // DESIGN §8.15: closing with unsaved text or files asks first.
  const requestClose = () => {
    if (files.saved) {
      if (files.unsaved === 0) return close();
      return confirmLeaveFiles(files.unsaved, files.uploading, close);
    }
    if (!content.current.trim() && files.rows.length === 0) return close();
    Alert.alert("Discard changes?", undefined, [
      { text: "Keep editing", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: close },
    ]);
  };

  const finish = (end: UploadEnd) => {
    if (end !== "saved") return;
    toast("Captured to Inbox");
    close();
  };

  const submit = async () => {
    // Files with no text are named by the first of them.
    const text = content.current.trim() ? content.current : files.rows[0]?.name;
    const parsed = inboxCreateSchema.safeParse({ content: text ?? content.current });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Write something to capture.");
      return;
    }
    setError(undefined);
    setFailed(null);
    try {
      if (files.rows.length > 0) return finish(await files.save(parsed.data.content));
      setQueueing(true);
      await queueChange(captureToInbox, parsed.data);
      finish("saved");
    } catch (cause) {
      // The text and files stay, so nothing is lost.
      setFailed(
        cause instanceof ApiError
          ? `Couldn't save it. ${cause.message} Your text and files are still here.`
          : "Couldn't save the capture. Try again.",
      );
    } finally {
      setQueueing(false);
    }
  };

  const add = () => {
    setFailed(null);
    files.add().catch(() => setFailed("Couldn't open those files. Try again."));
  };

  return (
    <Sheet
      open={open}
      title="Capture"
      onClose={requestClose}
      busy={busy}
      footer={
        <CaptureFooter
          rows={files.rows}
          saved={files.saved}
          uploading={files.uploading}
          busy={busy}
          blocked={needsConnection ? "Files need a connection" : undefined}
          onCapture={() => void submit()}
          onClose={requestClose}
        />
      }
    >
      {moreWaiting ? <Notice>Another share is waiting. It opens after this one.</Notice> : null}
      {failed ? <Notice tone="danger">{failed}</Notice> : null}
      {needsConnection ? (
        <Notice tone="attention">
          Files need a connection. Nothing is saved yet: keep this open until you&apos;re online, or
          remove the files to capture only the text.
        </Notice>
      ) : null}
      {files.saved && !files.uploading && files.unsaved > 0 ? (
        <Notice tone="attention">
          {`Saved to your Inbox. ${fileCountText(files.unsaved)} not uploaded.`}
        </Notice>
      ) : null}
      <Field
        label="What's on your mind?"
        placeholder={files.rows.length > 0 ? "Optional" : "e.g. Call the bank about the loan"}
        defaultValue={initial}
        error={limit ?? error}
        // With files shared in, the keyboard would cover them.
        autoFocus={!shared}
        editable={!files.saved}
        area
        onChangeText={(next) => {
          content.current = next;
          setLimit(tooLong(next));
          setError(undefined);
        }}
      />
      <CaptureFiles
        rows={files.rows}
        refused={files.refused}
        saved={files.saved}
        online={online}
        uploading={files.uploading}
        onRemove={files.remove}
        onRetry={(row) => void files.retry(row).then(finish)}
      />
      {!files.saved && files.rows.length < MAX_FILES_PER_ITEM ? (
        <Button
          label="Add file"
          variant="secondary"
          loading={files.picking}
          disabled={!online}
          accessibilityHint={online ? "Photos and PDFs" : "Needs a connection"}
          onPress={add}
        />
      ) : null}
    </Sheet>
  );
}
