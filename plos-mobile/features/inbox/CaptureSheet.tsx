import { inboxCreateSchema } from "@/lib/validations/inbox";
import { useRef, useState } from "react";
import { Alert } from "react-native";
import { Button } from "~/components/ui/Button";
import { Field } from "~/components/ui/Field";
import { Notice } from "~/components/ui/Notice";
import { Sheet } from "~/components/ui/Sheet";
import { useToast } from "~/components/ui/Toast";
import { useSyncActions } from "~/lib/sync/provider";
import { tooLong } from "./long-note";
import { captureToInbox } from "./offline";

/**
 * Capture (DESIGN §7.3, PRD FR-INB-01, FR-MOB-04): saves to the Inbox for
 * sorting later, up to 100,000 characters, kept as written. Enter starts a new
 * line; Capture saves. It works offline: the capture waits in the queue and the
 * app bar shows it as waiting until it's sent. `initial` fills it in, e.g. with
 * text shared from another app (DESIGN §17.7).
 */
export function CaptureSheet({
  open,
  onClose,
  initial = "",
}: {
  open: boolean;
  onClose: () => void;
  initial?: string;
}) {
  const { queueChange } = useSyncActions();
  const toast = useToast();
  // The field keeps its own text: sending a very long one back to it at each key is slow.
  const content = useRef(initial);
  const [limit, setLimit] = useState(() => tooLong(initial));
  const [error, setError] = useState<string | undefined>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const close = () => {
    content.current = initial;
    setLimit(tooLong(initial));
    setError(undefined);
    setFailed(false);
    onClose();
  };

  // DESIGN §8.15: closing with unsaved text asks first.
  const requestClose = () => {
    if (!content.current.trim()) return close();
    Alert.alert("Discard changes?", undefined, [
      { text: "Keep editing", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: close },
    ]);
  };

  const submit = async () => {
    const parsed = inboxCreateSchema.safeParse({ content: content.current });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Write something to capture.");
      return;
    }
    setError(undefined);
    setFailed(false);
    setBusy(true);
    try {
      await queueChange(captureToInbox, parsed.data);
      toast("Captured to Inbox");
      close();
    } catch {
      // Only the phone's own database can fail here; the text stays so nothing is lost.
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      title="Capture"
      onClose={requestClose}
      busy={busy}
      footer={<Button label="Capture" fill loading={busy} onPress={() => void submit()} />}
    >
      {failed ? <Notice tone="danger">Couldn&apos;t save the capture. Try again.</Notice> : null}
      <Field
        label="What's on your mind?"
        placeholder="e.g. Call the bank about the loan"
        defaultValue={initial}
        error={limit ?? error}
        autoFocus
        area
        onChangeText={(next) => {
          content.current = next;
          setLimit(tooLong(next));
          setError(undefined);
        }}
      />
    </Sheet>
  );
}
