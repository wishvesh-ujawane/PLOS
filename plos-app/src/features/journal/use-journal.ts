"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, apiFetch } from "@/lib/query";

/** Mirrors `DailyEntryDto` / `JournalDto` (src/server/journal/service.ts, API §7.7). */
export interface DailyEntry {
  date: string;
  oneThing: string | null;
  oneThingDone: boolean;
  oneThingDoneAt: string | null;
  did: string | null;
  offTrack: string | null;
  mood: number | null;
  energy: number | null;
  updatedAt: string;
}

export interface JournalEntry {
  date: string;
  contentJson: { type: "doc"; content?: unknown[] };
  contentText: string;
  updatedAt: string;
}

export const JOURNAL_KEY = ["journal"] as const;

export function useEntries(from: string, to: string) {
  return useQuery({
    queryKey: [...JOURNAL_KEY, "entries", from, to],
    queryFn: () => apiFetch<DailyEntry[]>(`/api/daily-entries?from=${from}&to=${to}`),
  });
}

export function useEntry(date: string) {
  return useQuery({
    queryKey: [...JOURNAL_KEY, "entry", date],
    queryFn: () => apiFetch<DailyEntry | null>(`/api/daily-entries/${date}`),
  });
}

export function useJournalDoc(date: string) {
  return useQuery({
    queryKey: [...JOURNAL_KEY, "doc", date],
    queryFn: () => apiFetch<JournalEntry | null>(`/api/journal/${date}`),
  });
}

export type SaveState = "idle" | "saving" | "saved" | "error" | "conflict";

export const SAVE_LABELS: Record<SaveState, string> = {
  idle: "",
  saving: "Saving…",
  saved: "Saved",
  error: "Couldn't save. Your text is kept here; it retries on the next change.",
  conflict: "This changed on another device. Reload to see the latest.",
};

/**
 * Debounced autosave with `expectedUpdatedAt` (API §3.5). Each save sends the
 * version it is based on; a 409 stops saving and asks for a reload, so edits
 * from two devices never overwrite each other silently.
 */
export function useAutosave<T>(
  url: string,
  initialUpdatedAt: string | null,
  delayMs = 800,
): {
  state: SaveState;
  schedule: (body: T) => void;
  flush: () => Promise<void>;
} {
  const client = useQueryClient();
  const [state, setState] = React.useState<SaveState>("idle");
  const version = React.useRef(initialUpdatedAt);
  const queued = React.useRef<T | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const running = React.useRef<Promise<void> | null>(null);
  const blocked = React.useRef(false);

  const flush = React.useCallback(async (): Promise<void> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (running.current) await running.current;
    // Save until nothing is queued: typing during a save queues the next one.
    while (queued.current !== null && !blocked.current) {
      const body = queued.current;
      queued.current = null;
      setState("saving");
      const attempt = (async () => {
        try {
          const saved = await apiFetch<{ updatedAt: string }>(url, {
            method: "PUT",
            body: { ...body, ...(version.current ? { expectedUpdatedAt: version.current } : {}) },
          });
          version.current = saved.updatedAt;
          setState(queued.current === null ? "saved" : "saving");
          void client.invalidateQueries({ queryKey: [...JOURNAL_KEY, "entries"] });
          return true;
        } catch (err) {
          if (err instanceof ApiError && err.status === 409) {
            blocked.current = true;
            setState("conflict");
          } else {
            queued.current ??= body;
            setState("error");
          }
          return false;
        }
      })();
      running.current = attempt.then(() => undefined);
      const ok = await attempt;
      running.current = null;
      if (!ok) break;
    }
  }, [client, url]);
  const schedule = React.useCallback(
    (body: T) => {
      if (blocked.current) return;
      queued.current = body;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), delayMs);
    },
    [delayMs, flush],
  );

  // Save anything still waiting when the day changes or the page closes.
  React.useEffect(() => () => void flush(), [flush]);

  return { state, schedule, flush };
}
