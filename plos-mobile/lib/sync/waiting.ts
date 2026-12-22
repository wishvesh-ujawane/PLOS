import type { QueuedChange } from "./outbox";
import type { SyncStatus } from "./runner";

/**
 * The waiting changes as screens see them (ARCHITECTURE §19.5: "the app
 * patches them for its own waiting changes"). Read again from the queue on
 * every sync status change; reads are coalesced so a burst costs one or two.
 */
export interface WaitingList {
  get(): readonly QueuedChange[];
  subscribe(listener: () => void): () => void;
  reload(): Promise<void>;
}

export function createWaitingList(read: () => Promise<QueuedChange[]>): WaitingList {
  let list: readonly QueuedChange[] = [];
  let reading: Promise<void> | null = null;
  let again = false;
  const listeners = new Set<() => void>();

  async function readAll(): Promise<void> {
    do {
      again = false;
      try {
        list = await read();
      } catch {
        // The previous list stays on screen; the next status change reads again.
        return;
      }
      for (const listener of listeners) listener();
    } while (again);
  }

  return {
    get: () => list,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    reload() {
      if (reading) {
        again = true;
        return reading;
      }
      reading = readAll().finally(() => {
        reading = null;
      });
      return reading;
    },
  };
}

/**
 * Tells when the server accepted changes, so saved answers are out of date:
 * the queue is shorter than when the last send started. The runner counts the
 * queue just after a send ends, so the drop can arrive in a later status.
 */
export function createAcceptedTracker(): (status: SyncStatus) => boolean {
  let atSendStart: number | null = null;
  return (status) => {
    if (status.sending) {
      atSendStart ??= status.waiting;
      return false;
    }
    if (atSendStart === null || status.waiting >= atSendStart) return false;
    atSendStart = null;
    return true;
  };
}
