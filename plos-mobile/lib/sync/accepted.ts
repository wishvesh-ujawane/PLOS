import type { KeyValue } from "~/lib/store/database";
import type { QueuedChange } from "./outbox";

/**
 * Changes the background task already sent (D-03). The screens' saved answers
 * don't know about them yet, so until fresh data arrives they're laid over the
 * saved answers like waiting changes. Without this, opening the app offline
 * would show the day without text written earlier.
 */
export interface AcceptedChange {
  change: QueuedChange;
  /** The server's answer: for a document, its saved version. */
  data: unknown;
}

const KEY = "sentInBackground";
/** More than a day's changes; the oldest are dropped first. */
const MAX_KEPT = 200;

export function acceptedLog(meta: KeyValue) {
  const read = async (): Promise<AcceptedChange[]> => {
    const saved = await meta.get(KEY);
    if (!saved) return [];
    try {
      // Written only by `add` below.
      return JSON.parse(saved) as AcceptedChange[];
    } catch {
      return [];
    }
  };
  return {
    read,
    async add(change: QueuedChange, data: unknown): Promise<void> {
      const kept = [...(await read()), { change, data }].slice(-MAX_KEPT);
      await meta.set(KEY, JSON.stringify(kept));
    },
    clear: () => meta.remove(KEY),
  };
}
