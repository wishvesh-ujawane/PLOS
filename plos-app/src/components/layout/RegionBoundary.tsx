"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { SkeletonRegion } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/states";
import { ApiError, LOADING_DELAY_MS, LOADING_MIN_MS } from "@/lib/query";

/**
 * Region error boundary (DESIGN §8.19, §10.3): a failed card shows its own
 * error state with "Try again"; the rest of the page keeps working.
 */
export class RegionBoundary extends React.Component<
  { children: React.ReactNode; message?: string },
  { error: Error | null }
> {
  override state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override render() {
    if (this.state.error) {
      return (
        <ErrorState
          message={this.props.message}
          code={this.state.error instanceof ApiError ? this.state.error.code : "RENDER"}
          onRetry={() => this.setState({ error: null })}
        />
      );
    }
    return this.props.children;
  }
}

/**
 * Skeleton timing (DESIGN §10.1): appears only after 150 ms of loading, and
 * once shown stays at least 300 ms, so fast loads never flicker.
 */
export function useDelayedLoading(loading: boolean): boolean {
  const [visible, setVisible] = React.useState(false);
  const shownAt = React.useRef<number | null>(null);

  React.useEffect(() => {
    if (loading) {
      const timer = setTimeout(() => {
        shownAt.current = Date.now();
        setVisible(true);
      }, LOADING_DELAY_MS);
      return () => clearTimeout(timer);
    }
    if (shownAt.current === null) return;
    const remaining = Math.max(0, LOADING_MIN_MS - (Date.now() - shownAt.current));
    const timer = setTimeout(() => {
      shownAt.current = null;
      setVisible(false);
    }, remaining);
    return () => clearTimeout(timer);
  }, [loading]);

  return visible;
}

/**
 * One query-backed region: skeleton → error with retry → empty → content.
 * `isEmpty` decides between the empty state and the content. Once something has
 * loaded, a failed refresh keeps it on screen with a notice (PRD §14.2).
 */
export function QueryRegion<T>({
  query,
  isEmpty,
  empty,
  skeleton,
  loadingLabel = "Loading",
  errorMessage,
  children,
}: {
  query: {
    data: T | undefined;
    isPending: boolean;
    isError: boolean;
    error: unknown;
    refetch: () => unknown;
  };
  isEmpty?: (data: T) => boolean;
  empty?: React.ReactNode;
  skeleton?: React.ReactNode;
  loadingLabel?: string;
  errorMessage?: string;
  children: (data: T) => React.ReactNode;
}) {
  const showSkeleton = useDelayedLoading(query.isPending);
  if (query.isPending || (showSkeleton && query.data === undefined)) {
    return showSkeleton ? (skeleton ?? <SkeletonRegion label={loadingLabel} />) : null;
  }
  if (query.data === undefined) {
    const error = query.error;
    return (
      <ErrorState
        message={errorMessage}
        code={error instanceof ApiError ? (error.requestId ?? error.code) : undefined}
        onRetry={() => void query.refetch()}
      />
    );
  }
  return (
    <>
      {query.isError ? <StaleNotice query={query} /> : null}
      {isEmpty?.(query.data) && empty ? (
        empty
      ) : (
        <RegionBoundary>{children(query.data)}</RegionBoundary>
      )}
    </>
  );
}

/** A refresh failed while earlier data is still on screen. The session banner covers a 401. */
export function StaleNotice({ query }: { query: { error: unknown; refetch: () => unknown } }) {
  if (query.error instanceof ApiError && query.error.status === 401) return null;
  return (
    <Notice
      className="mb-3"
      action={
        <Button variant="secondary" size="sm" onClick={() => void query.refetch()}>
          Try again
        </Button>
      }
    >
      Couldn&apos;t refresh this. Showing what loaded last.
    </Notice>
  );
}
