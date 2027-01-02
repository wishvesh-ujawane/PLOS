import { randomUUID } from "expo-crypto";
import { router } from "expo-router";
import { useShareIntentContext } from "expo-share-intent";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useToast } from "~/components/ui/Toast";
import { MAX_IMPORT_BYTES } from "~/features/finance/ImportScreen";
import { CaptureSheet } from "~/features/inbox/CaptureSheet";
import { useAppOpen } from "~/features/lock/AppLock";
import { useSyncStatus } from "~/lib/sync/provider";
import { takeShare } from "./intake";
import { holdSharedFile } from "./pending";
import { createShareQueue } from "./queue";
import type { SharedContent } from "./shared";

interface Held {
  id: string;
  content: SharedContent;
}

/**
 * Share into PLOS (PRD FR-MOB-11, DESIGN §17.7): text, a link, pictures or PDFs open
 * the Capture sheet filled in; a CSV file opens the import at its preview. Nothing is
 * shown or sent until the app is unlocked. Shares are held here, not in the share
 * intent, which is cleared when the app is left (e.g. for Add file or the unlock PIN),
 * and are taken one at a time, so a new one never replaces what's open.
 */
export function ShareHandler() {
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
  const appOpen = useAppOpen();
  const { online } = useSyncStatus();
  const toast = useToast();
  const [queue] = useState(() => createShareQueue<Held>());
  const held = useSyncExternalStore(queue.subscribe, queue.get);
  const [shown, setShown] = useState<string | null>(null);
  const taken = useRef<unknown>(null);
  const head = held[0];

  useEffect(() => {
    if (!hasShareIntent || taken.current === shareIntent) return;
    taken.current = shareIntent;
    const content = takeShare(shareIntent);
    if (content) queue.add({ id: randomUUID(), content });
    resetShareIntent();
  }, [hasShareIntent, shareIntent, resetShareIntent, queue]);

  useEffect(() => {
    if (!appOpen || !head) return;
    const { content } = head;
    if (content.kind === "refused") toast(content.message);
    else if (content.kind === "csv") {
      const { uri, name, mimeType, size } = content.file;
      if (!online) toast("Importing needs a connection. Share the file again when you're online.");
      else if (size !== null && size > MAX_IMPORT_BYTES) toast("This file is over 4 MB.");
      else {
        holdSharedFile({ uri, name: name ?? "", mimeType: mimeType ?? "" });
        router.push("/finance/import");
      }
    } else return;
    queue.next();
  }, [appOpen, head, online, toast, queue]);

  // Once shown, a sheet stays mounted behind the lock, so nothing typed or picked is lost.
  if (appOpen && head && shown !== head.id) setShown(head.id);
  if (!head || (!appOpen && shown !== head.id)) return null;

  const { content } = head;
  if (content.kind !== "text" && content.kind !== "files") return null;
  return (
    <CaptureSheet
      key={head.id}
      open
      {...(content.kind === "text" ? { initial: content.text } : { shared: content })}
      moreWaiting={held.length > 1}
      onClose={queue.next}
    />
  );
}
