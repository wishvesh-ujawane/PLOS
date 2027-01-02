"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/query";
import type { LinkType, RelatedItem } from "@/lib/validations/link";

export const LINKS_KEY = ["links"] as const;

/** The record whose related items are shown. */
export interface LinkEnd {
  type: LinkType;
  id: string;
}

const relatedKey = ({ type, id }: LinkEnd) => [...LINKS_KEY, type, id] as const;

/** What is related to one record (API §7.6d). It loads apart from the record itself. */
export function useRelated(end: LinkEnd) {
  return useQuery({
    queryKey: relatedKey(end),
    queryFn: () => apiFetch<RelatedItem[]>(`/api/links?${new URLSearchParams({ ...end })}`),
    // Renames and deletes happen elsewhere; what was loaded shows while it is checked.
    staleTime: 0,
  });
}

export function useLinkActions(end: LinkEnd) {
  const client = useQueryClient();
  // A link shows on both of its records.
  const refresh = () => client.invalidateQueries({ queryKey: LINKS_KEY });
  return {
    async add(toType: string, toId: string) {
      await apiFetch("/api/links", {
        method: "POST",
        body: { fromType: end.type, fromId: end.id, toType, toId },
      });
      await refresh();
    },
    /** The row goes at once; it comes back if the server refuses. */
    async remove(linkId: string) {
      const key = relatedKey(end);
      await client.cancelQueries({ queryKey: key });
      client.setQueryData<RelatedItem[]>(key, (items) => items?.filter((i) => i.id !== linkId));
      try {
        await apiFetch(`/api/links/${linkId}`, { method: "DELETE" });
      } finally {
        void refresh();
      }
    },
  };
}
