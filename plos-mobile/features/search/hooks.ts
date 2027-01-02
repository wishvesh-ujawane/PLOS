import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useApi, useSyncMeta, useSyncStatus } from "~/lib/sync/provider";
import { recentStore } from "./recent";
import { cleanQuery, isSearchable, SEARCH_KEY, searchOptions, searchView } from "./results";

/** The web's pause before asking. */
const PAUSE_MS = 250;

/** Results for what is typed, asked for after a short pause. Online only (FR-MOB-06). */
export function useSearch(text: string) {
  const api = useApi();
  const { online } = useSyncStatus();
  const typed = cleanQuery(text);
  const [asked, setAsked] = useState(typed);
  useEffect(() => {
    const timer = setTimeout(() => setAsked(typed), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  const query = useQuery({
    ...searchOptions(api, asked),
    enabled: online && isSearchable(typed) && isSearchable(asked),
  });
  const view = searchView({
    typed,
    asked,
    online,
    answer: query.data,
    failed: query.isError,
  });
  return { view, error: query.error, retry: () => void query.refetch() };
}

export function useRecentSearches() {
  const meta = useSyncMeta();
  const client = useQueryClient();
  const store = useMemo(() => recentStore(meta), [meta]);
  const [recent, setRecent] = useState<string[]>([]);

  useEffect(() => {
    // An answer saved when the app was closed on this screen isn't kept.
    client.removeQueries({ queryKey: SEARCH_KEY, type: "inactive" });
    // A list that can't be read is shown as none; searching still works.
    store.read().then(setRecent, () => setRecent([]));
  }, [store, client]);

  return {
    recent,
    add(text: string) {
      // Best effort: a search that isn't remembered only has to be typed again.
      store.add(text).then(setRecent, () => undefined);
    },
    async clear() {
      await store.clear();
      setRecent([]);
      client.removeQueries({ queryKey: SEARCH_KEY, type: "inactive" });
    },
  };
}
