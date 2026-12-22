import type { ReactNode } from "react";
import { EmptyState } from "~/components/ui/EmptyState";
import { ErrorState } from "~/components/ui/ErrorState";
import { Skeleton } from "~/components/ui/Skeleton";
import { ApiError } from "~/lib/api/client";

/**
 * The states of one data region (DESIGN §10, §17.2): saved data always shows
 * when there is some; otherwise a skeleton while loading, "Connect once to
 * load …" when the phone has never had it, or the region's error state.
 */
export function QueryRegion<T>({
  query,
  what,
  isEmpty,
  empty,
  children,
}: {
  query: {
    data: T | undefined;
    isPending: boolean;
    fetchStatus: "fetching" | "paused" | "idle";
    error: unknown;
    refetch: () => unknown;
  };
  /** Plural noun for the messages, e.g. "your inbox". */
  what: string;
  isEmpty: (data: T) => boolean;
  empty: ReactNode;
  children: (data: T) => ReactNode;
}) {
  if (query.data !== undefined) return <>{isEmpty(query.data) ? empty : children(query.data)}</>;
  if (query.isPending && query.fetchStatus === "paused") {
    return <EmptyState title={`Connect once to load ${what}.`} />;
  }
  if (query.isPending) return <Skeleton label={`Loading ${what}`} />;
  const reason =
    query.error instanceof ApiError ? query.error.message : "Something went wrong on this phone.";
  return (
    <ErrorState
      message={`Couldn't load ${what}. ${reason} Nothing was lost.`}
      onRetry={() => void query.refetch()}
    />
  );
}
