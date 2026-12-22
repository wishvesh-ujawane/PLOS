import { QueryClient } from "@tanstack/react-query";
import type { PersistedClient, Persister } from "@tanstack/react-query-persist-client";
import { isRetryable } from "~/lib/api/client";
import type { KeyValue } from "~/lib/store/database";

/**
 * Server answers saved on the phone (ARCHITECTURE §19.5). Screens render the
 * saved answer first and refresh it when online; the whole cache is saved in
 * the encrypted database so it's there after a restart, offline.
 */

/** Saved answers older than this are dropped on start (a week offline). */
export const SAVED_FOR_MS = 7 * 24 * 60 * 60 * 1000;
/** A saved answer is refreshed in the background once it's older than this (web: 30 s). */
export const FRESH_FOR_MS = 30_000;
/** GET retries (API §13.3): up to 2, after 0.5 s and 2 s, only when a retry may help. */
const RETRY_DELAYS_MS = [500, 2000] as const;

export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  return failureCount < RETRY_DELAYS_MS.length && isRetryable(error);
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Show what's saved even offline; fetch when there's a connection.
        networkMode: "offlineFirst",
        staleTime: FRESH_FOR_MS,
        gcTime: SAVED_FOR_MS,
        retry: shouldRetryQuery,
        retryDelay: (attempt) => RETRY_DELAYS_MS[attempt] ?? RETRY_DELAYS_MS[1],
      },
      mutations: {
        // Changes that may wait go through the outbox; online-only changes aren't retried.
        networkMode: "always",
        retry: false,
      },
    },
  });
}

const CLIENT_KEY = "client";

/** Saves the query cache as one row of `query_cache`. */
export function databasePersister(kv: () => Promise<KeyValue>): Persister {
  return {
    async persistClient(client: PersistedClient) {
      await (await kv()).set(CLIENT_KEY, JSON.stringify(client));
    },
    async restoreClient() {
      const saved = await (await kv()).get(CLIENT_KEY);
      if (!saved) return undefined;
      try {
        return JSON.parse(saved) as PersistedClient;
      } catch {
        // Unreadable: start empty and let the screens fetch again.
        return undefined;
      }
    },
    async removeClient() {
      await (await kv()).remove(CLIENT_KEY);
    },
  };
}
