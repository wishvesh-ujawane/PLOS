import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useApi, useSyncActions, useWaitingChanges } from "~/lib/sync/provider";
import type { QueueAction } from "~/lib/sync/registry";
import { baseStep } from "./base";
import {
  dailyEntrySchema,
  entriesSchema,
  journalEntrySchema,
  type DailyEntry,
  type JournalDoc,
} from "./schemas";
import { documentWithWaiting } from "./waiting";

export const JOURNAL_KEY = ["journal"] as const;
/** The web's autosave delay. */
const SAVE_AFTER_MS = 800;

const emptyEntry = (date: string): DailyEntry => ({
  date,
  oneThing: null,
  oneThingDone: false,
  oneThingDoneAt: null,
  did: null,
  offTrack: null,
  mood: null,
  energy: null,
  updatedAt: "",
});

/** One day's check-in (API §7.7) with this phone's unsent saves applied. */
export function useDailyEntry(date: string) {
  const api = useApi();
  const waiting = useWaitingChanges();
  const query = useQuery({
    queryKey: [...JOURNAL_KEY, "entry", date],
    queryFn: async ({ signal }) =>
      (
        await api.request(`/api/daily-entries/${date}`, {
          schema: dailyEntrySchema.nullable(),
          signal,
        })
      ).data,
  });
  const shown = useMemo(
    () =>
      documentWithWaiting(
        query.data ?? null,
        `/api/daily-entries/${date}`,
        waiting,
        emptyEntry(date),
      ),
    [query.data, date, waiting],
  );
  return { query, entry: shown.value, waiting: shown.waiting, basedOn: shown.basedOn };
}

/** One day's journal document with this phone's unsent saves applied. */
export function useJournalDoc(date: string) {
  const api = useApi();
  const waiting = useWaitingChanges();
  const query = useQuery({
    queryKey: [...JOURNAL_KEY, "doc", date],
    queryFn: async ({ signal }) =>
      (await api.request(`/api/journal/${date}`, { schema: journalEntrySchema.nullable(), signal }))
        .data,
  });
  const shown = useMemo(() => {
    const empty: JournalDoc = {
      date,
      contentJson: { type: "doc" },
      contentText: "",
      updatedAt: "",
    };
    return documentWithWaiting(query.data ?? null, `/api/journal/${date}`, waiting, empty);
  }, [query.data, date, waiting]);
  return { query, journal: shown.value, waiting: shown.waiting, basedOn: shown.basedOn };
}

export function useEntries(from: string, to: string) {
  const api = useApi();
  return useQuery({
    queryKey: [...JOURNAL_KEY, "entries", from, to],
    queryFn: async ({ signal }) =>
      (
        await api.request(`/api/daily-entries?from=${from}&to=${to}`, {
          schema: entriesSchema,
          signal,
        })
      ).data,
  });
}

/**
 * Autosave through the queue (the web's useAutosave, API §3.5): typing is
 * saved on the phone 0.8 s after it stops, and whatever is pending is saved
 * when the screen closes. Saves of one document merge until they're sent.
 */
export function useQueuedAutosave<I>(action: QueueAction<I>, onFailed: () => void) {
  const { queueChange } = useSyncActions();
  const typed = useRef<I | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Saves handed to the queue but not in it yet. */
  const handing = useRef(0);

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const input = typed.current;
    typed.current = null;
    if (input === null) return;
    handing.current += 1;
    queueChange(action, input)
      .catch(onFailed)
      .finally(() => {
        handing.current -= 1;
      });
  }, [action, onFailed, queueChange]);

  const schedule = useCallback(
    (input: I) => {
      typed.current = input;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, SAVE_AFTER_MS);
    },
    [flush],
  );

  /** Typed here and not in the queue yet. */
  const pending = useCallback(() => typed.current !== null || handing.current > 0, []);

  useEffect(() => flush, [flush]);
  return { schedule, flush, pending };
}

/**
 * The version the text on screen is based on (D-02). A newer version from the
 * server replaces both together, and only when nothing typed here is unsent;
 * otherwise the save goes out with the old version and shows as a conflict.
 */
export function useBaseVersion(options: {
  server: string | null;
  /** A save of this document is still in the queue. */
  waiting: boolean;
  /** The version that waiting save is based on. */
  basedOn: string | null;
  pending: () => boolean;
  /** Whether the server's answer is what's on screen. */
  same: () => boolean;
  adopt: () => void;
}): () => string | null {
  const { server, waiting, basedOn, pending, same, adopt } = options;
  // With a save waiting, the text on screen is that save's, not the server's: naming
  // the server's newer version would replace a change made elsewhere unseen.
  const base = useRef(waiting ? basedOn : server);
  useEffect(() => {
    const step = baseStep({
      base: base.current,
      server,
      unsent: waiting || pending(),
      same: same(),
    });
    if (step === "keep") return;
    base.current = server;
    if (step === "adopt") adopt();
    // `same` and `adopt` read the latest render; only a new version or a finished save matters.
  }, [server, waiting]); // eslint-disable-line react-hooks/exhaustive-deps
  return useCallback(() => base.current, []);
}
