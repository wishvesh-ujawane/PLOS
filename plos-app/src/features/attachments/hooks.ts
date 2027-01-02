"use client";

import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/query";

/** A read link works for an hour (FR-ATT-03), so it's asked for again before that. */
const LINK_MS = 50 * 60 * 1000;

export function useFileUrl(id: string) {
  return useQuery({
    queryKey: ["attachments", id, "url"],
    queryFn: () => apiFetch<{ url: string }>(`/api/attachments/${id}/url`),
    staleTime: LINK_MS,
    gcTime: LINK_MS / 5,
    refetchInterval: LINK_MS,
  });
}
