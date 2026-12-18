import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useApi, useSyncActions, useWaitingChanges } from "~/lib/sync/provider";
import type { QueueAction } from "~/lib/sync/registry";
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
  return { query, entry: shown.value, waiting: shown.waiting };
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
  return { query, journal: shown.value, waiting: shown.waiting };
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
  const pending = useRef<I | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const input = pending.current;
    pending.current = null;
    if (input !== null) queueChange(action, input).catch(onFailed);
  }, [action, onFailed, queueChange]);

  const schedule = useCallback(
    (input: I) => {
      pending.current = input;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, SAVE_AFTER_MS);
    },
    [flush],
  );

  useEffect(() => flush, [flush]);
  return { schedule, flush };
}
