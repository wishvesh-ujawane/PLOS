import { useInfiniteQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useApi, useWaitingChanges } from "~/lib/sync/provider";
import { withWaitingApprovals } from "./offline";
import { approvalListSchema } from "./schemas";

export const APPROVALS_KEY = ["approvals"] as const;
const PAGE = 50;

/** Pending approvals, soonest to expire first (API §7.16), without ones decided on this phone. */
export function useApprovals() {
  const api = useApi();
  const waiting = useWaitingChanges();
  const query = useInfiniteQuery({
    queryKey: [...APPROVALS_KEY, "list"],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const params = new URLSearchParams({ limit: String(PAGE) });
      if (pageParam) params.set("cursor", pageParam);
      const { data, meta } = await api.request(`/api/approvals?${params}`, {
        schema: approvalListSchema,
        signal,
      });
      return {
        items: data,
        total: typeof meta?.total === "number" ? meta.total : data.length,
        nextCursor: typeof meta?.nextCursor === "string" ? meta.nextCursor : null,
      };
    },
    getNextPageParam: (last) => last.nextCursor,
  });
  const items = useMemo(
    () => withWaitingApprovals(query.data?.pages.flatMap((p) => p.items) ?? [], waiting),
    [query.data, waiting],
  );
  const loaded = query.data?.pages.reduce((n, page) => n + page.items.length, 0) ?? 0;
  const total = query.data?.pages[0]?.total ?? 0;
  // The server's total, less the ones decided on this phone and not yet sent.
  return { query, items, count: Math.max(0, total - (loaded - items.length)) };
}
