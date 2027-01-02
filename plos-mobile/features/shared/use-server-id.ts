import { useQuery } from "@tanstack/react-query";
import { outboxStore } from "~/lib/store/database";
import { appDatabase } from "~/lib/store/open";
import { useWaitingChanges } from "~/lib/sync/provider";
import { isTempId } from "~/lib/sync/temp-ids";

/**
 * The id the server gave an item made on this phone, once it has been sent;
 * any other id as it is. The temporary id stays valid for changes: the queue
 * swaps it when it sends them (ARCHITECTURE §19.5).
 */
export function useServerId(id: string | null): string | null {
  const waiting = useWaitingChanges();
  const sent = isTempId(id) && !waiting.some((change) => change.createsId === id);
  const { data } = useQuery({
    queryKey: ["sync", "server-id", id],
    queryFn: async () => {
      const ids = await outboxStore(await appDatabase()).idMap();
      return (id && ids.get(id)) || null;
    },
    enabled: sent,
    gcTime: 0,
  });
  return (sent && data) || id;
}
