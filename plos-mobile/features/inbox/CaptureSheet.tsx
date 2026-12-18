import { inboxCreateSchema } from "@/lib/validations/inbox";
import { useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { Button } from "~/components/ui/Button";
import { Field } from "~/components/ui/Field";
import { Notice } from "~/components/ui/Notice";
import { Sheet } from "~/components/ui/Sheet";
import { useToast } from "~/components/ui/Toast";
import { useSyncActions } from "~/lib/sync/provider";
import { space } from "~/lib/theme";
import { captureToInbox } from "./offline";

const MAX_LENGTH = 500;

/**
 * Capture (DESIGN §7.3, PRD FR-INB-01, FR-MOB-04): saves to the Inbox for
 * sorting later. It works offline: the capture waits in the queue and the app
 * bar shows it as waiting until it's sent. `initial` fills it in, e.g. with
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
  const [content, setContent] = useState(initial);
  const [error, setError] = useState<string | undefined>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const close = () => {
    setContent("");
    setError(undefined);
    setFailed(false);
    onClose();
  };

  // DESIGN §8.15: closing with unsaved text asks first.
  const requestClose = () => {
    if (!content.trim()) return close();
    Alert.alert("Discard changes?", undefined, [
      { text: "Keep editing", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: close },
    ]);
  };

  const submit = async () => {
    const parsed = inboxCreateSchema.safeParse({ content });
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
    <Sheet open={open} title="Capture" onClose={requestClose}>
      {failed ? <Notice tone="danger">Couldn&apos;t save the capture. Try again.</Notice> : null}
      <Field
        label="What's on your mind?"
        placeholder="e.g. Call the bank about the loan"
        value={content}
        error={error}
        maxLength={MAX_LENGTH}
        autoFocus
        multiline
        returnKeyType="done"
        submitBehavior="submit"
        onSubmitEditing={() => void submit()}
        onChangeText={(next) => {
          setContent(next);
          if (error) setError(undefined);
        }}
      />
      <View style={styles.actions}>
        <Button label="Capture" loading={busy} onPress={() => void submit()} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  actions: { alignItems: "flex-end", gap: space[2] },
});
