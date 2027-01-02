"use client";

import { useQuery } from "@tanstack/react-query";
import * as React from "react";
import { apiFetchList } from "@/lib/query";
import { SEARCH_MAX_LENGTH, SEARCH_MIN_LENGTH, type SearchResult } from "@/lib/validations/search";

const DELAY_MS = 250;

/** Results for what is typed, asked for after a short pause (API §7.6a). */
export function useSearch(text: string) {
  const typed = text.trim().slice(0, SEARCH_MAX_LENGTH);
  const [asked, setAsked] = React.useState(typed);
  React.useEffect(() => {
    const timer = window.setTimeout(() => setAsked(typed), DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [typed]);

  const active = typed.length >= SEARCH_MIN_LENGTH && typed !== "?";
  const query = useQuery({
    queryKey: ["search", asked],
    enabled: active && asked.length >= SEARCH_MIN_LENGTH,
    queryFn: ({ signal }) =>
      apiFetchList<SearchResult[]>(`/api/search?${new URLSearchParams({ q: asked })}`, { signal }),
    staleTime: 0,
  });
  const current = active && asked === typed;
  return {
    results: current ? (query.data?.data ?? []) : [],
    /** Some kinds couldn't be searched; the others are shown. */
    partial: current && query.data?.meta.partial === true,
    searching: active && (!current || query.isFetching),
    failed: current && query.isError,
  };
}
