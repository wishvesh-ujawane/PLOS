import "server-only";
import { dehydrate, HydrationBoundary, QueryClient, type QueryKey } from "@tanstack/react-query";

/** One query a server page fills in before the browser asks for it. */
export interface Prefetch {
  key: QueryKey;
  /** The same service call the matching API route makes, for the signed-in user. */
  load: () => Promise<unknown>;
  /** A `useInfiniteQuery` list: `load` returns its first page. */
  infinite?: boolean;
}

/**
 * Server-side first data (PRD §9: Board ≤2 s on a phone over 4G). The page's
 * queries are filled in during the server render, so the first HTML already
 * shows real data and the browser skips one round trip per query after
 * hydration. Values go through JSON so the cache holds exactly what the API
 * would have sent (dates as strings, Decimals as strings). A failed prefetch
 * is left out, and the client fetches it as before.
 */
export async function Prefetched({
  queries,
  children,
}: {
  queries: Prefetch[];
  children: React.ReactNode;
}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wire = async (load: () => Promise<unknown>) =>
    JSON.parse(JSON.stringify((await load()) ?? null)) as unknown;
  await Promise.all(
    queries.map(({ key, load, infinite }) =>
      infinite
        ? client.prefetchInfiniteQuery({
            queryKey: key,
            initialPageParam: null,
            queryFn: () => wire(load),
            getNextPageParam: () => undefined,
          })
        : client.prefetchQuery({ queryKey: key, queryFn: () => wire(load) }),
    ),
  );
  return <HydrationBoundary state={dehydrate(client)}>{children}</HydrationBoundary>;
}
