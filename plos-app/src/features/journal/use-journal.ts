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
  conflict: "This day was also changed on another device.",
};

export interface Autosave<T, S> {
  state: SaveState;
  schedule: (body: T) => void;
  flush: () => Promise<void>;
  /**
   * Takes over a newer version read from the server, unless something typed here
   * is unsent. Returns whether the card should show it.
   */
  adopt: (updatedAt: string | null | undefined) => boolean;
  /** After a conflict: saves this text on top of the other version (see `combine`). */
  keepMine: () => Promise<{ other: S | null; kept: T } | null>;
  /** After a conflict: drops this text and returns the other version. */
  useOther: () => Promise<S | null>;
}

/**
 * Debounced autosave with `expectedUpdatedAt` (API §3.5). Each save sends the
 * version it is based on; a 409 stops saving and asks what to keep, so edits
 * from two devices never overwrite each other silently. Every accepted save goes
 * into the query cache, so coming back to the day shows it (D-01).
 */
export function useAutosave<T extends object, S extends { updatedAt: string }>(
  url: string,
  queryKey: readonly unknown[],
  initialUpdatedAt: string | null,
  /** Joins two versions with nothing lost. Then leaving in a conflict keeps both too. */
  combine?: (other: S, mine: T) => T,
  delayMs = 800,
): Autosave<T, S> {
  const client = useQueryClient();
  const [state, setState] = React.useState<SaveState>("idle");
  const version = React.useRef(initialUpdatedAt);
  const queued = React.useRef<T | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const running = React.useRef<Promise<void> | null>(null);
  const blocked = React.useRef(false);
  // The key is a new array on every render; its content only changes with the day.
  const cacheKey = React.useRef(queryKey);
  const join = React.useRef(combine);

  const flush = React.useCallback(
    async (keepalive = false): Promise<void> => {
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
            const saved = await apiFetch<S>(url, {
              method: "PUT",
              body: { ...body, ...(version.current ? { expectedUpdatedAt: version.current } : {}) },
              keepalive,
            });
            version.current = saved.updatedAt;
            client.setQueryData(cacheKey.current, saved);
            setState(queued.current === null ? "saved" : "saving");
            void client.invalidateQueries({ queryKey: [...JOURNAL_KEY, "entries"] });
            void client.invalidateQueries({ queryKey: ["board"] });
            return true;
          } catch (err) {
            queued.current ??= body;
            if (err instanceof ApiError && err.status === 409) {
              blocked.current = true;
              setState("conflict");
            } else {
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
    },
    [client, url],
  );

  const schedule = React.useCallback(
    (body: T) => {
      queued.current = body;
      // In a conflict the text is kept until the owner says what to do with it.
      if (blocked.current) return;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), delayMs);
    },
    [delayMs, flush],
  );

  const adopt = React.useCallback((updatedAt: string | null | undefined) => {
    if (!updatedAt || queued.current !== null || running.current || blocked.current) return false;
    // ISO times sort as text; an answer older than ours is a late one.
    if (version.current && updatedAt <= version.current) return false;
    version.current = updatedAt;
    return true;
  }, []);

  const readOther = React.useCallback(async () => {
    const other = await apiFetch<S | null>(url);
    client.setQueryData(cacheKey.current, other);
    version.current = other?.updatedAt ?? null;
    return other;
  }, [client, url]);

  const keepMine = React.useCallback(async () => {
    const other = await readOther();
    const mine = queued.current;
    if (mine === null) return null;
    const kept = other && join.current ? join.current(other, mine) : mine;
    queued.current = kept;
    blocked.current = false;
    await flush();
    return { other, kept };
  }, [flush, readOther]);

  const useOther = React.useCallback(async () => {
    const other = await readOther();
    queued.current = null;
    blocked.current = false;
    setState("idle");
    return other;
  }, [readOther]);

  /** The day changes or the page is left: nothing typed is dropped, also in a conflict. */
  const leave = React.useCallback(() => {
    if (blocked.current && queued.current !== null && join.current) {
      void keepMine().catch(() => undefined);
    } else void flush();
  }, [flush, keepMine]);

  // Save anything still waiting when the day changes, the page is left or the tab closes.
  React.useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void flush(true);
    };
    const onPageHide = () => void flush(true);
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
      leave();
    };
  }, [flush, leave]);

  return { state, schedule, flush, adopt, keepMine, useOther };
}
