import { router } from "expo-router";
import { useShareIntentContext } from "expo-share-intent";
import { useEffect } from "react";
import { useToast } from "~/components/ui/Toast";
import { MAX_IMPORT_BYTES } from "~/features/finance/ImportScreen";
import { CaptureSheet } from "~/features/inbox/CaptureSheet";
import { useAppOpen } from "~/features/lock/AppLock";
import { useSyncStatus } from "~/lib/sync/provider";
import { holdSharedFile } from "./pending";
import { capturedText, isCsv } from "./shared";

/**
 * Share into PLOS (PRD FR-MOB-11, DESIGN §17.7): text or a link opens the
 * Capture sheet filled in (it works offline); a CSV file opens the import at
 * its preview. Waits until the app is unlocked. Renders the sheet only.
 */
export function ShareHandler() {
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
  const appOpen = useAppOpen();
  const { online } = useSyncStatus();
  const toast = useToast();
  const file = hasShareIntent ? (shareIntent.files?.[0] ?? null) : null;
  const text = hasShareIntent && !file ? capturedText(shareIntent) : "";

  useEffect(() => {
    if (!appOpen || !file) return;
    if (!isCsv(file)) toast("PLOS imports CSV files. Share text or a link to capture it.");
    else if (!online)
      toast("Importing needs a connection. Share the file again when you're online.");
    else if (file.size !== null && file.size > MAX_IMPORT_BYTES) toast("This file is over 4 MB.");
    else {
      holdSharedFile({ uri: file.path, name: file.fileName, mimeType: file.mimeType });
      router.push("/finance/import");
    }
    resetShareIntent();
  }, [appOpen, file, online, toast, resetShareIntent]);

  if (!appOpen || !text) return null;
  return <CaptureSheet key={text} open initial={text} onClose={resetShareIntent} />;
}
