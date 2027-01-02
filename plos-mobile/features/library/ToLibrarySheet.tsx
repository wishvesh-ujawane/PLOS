import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { inboxItemSchema } from "~/features/inbox/schemas";
import { useApi, useSyncStatus } from "~/lib/sync/provider";
import { newNoteForm } from "./form";
import { useToLibrary } from "./hooks";
import { NoteFormSheet } from "./NoteFormSheet";

/**
 * "To Library" from the Inbox (FR-LIB-03). The item is read again first: the list
 * has only the start of a long text, and all of it must go into the new item.
 */
export function ToLibrarySheet({ id, onClose }: { id: string; onClose: () => void }) {
  const api = useApi();
  const { online } = useSyncStatus();
  const convert = useToLibrary();
  const item = useQuery({
    queryKey: ["inbox", "item", id],
    queryFn: async ({ signal }) =>
      (await api.request(`/api/inbox/${id}`, { schema: inboxItemSchema, signal })).data,
    staleTime: 0,
    refetchOnMount: "always",
  });
  // Only an answer from now, with all of the text, fills the form.
  const content =
    item.isFetchedAfterMount && !item.isError && item.data && !item.data.truncated
      ? item.data.content
      : null;
  // Once filled, a later refresh of the item leaves the form alone.
  const [source, setSource] = useState<string | null>(null);
  if (source === null && content !== null) setSource(content);

  return (
    <NoteFormSheet
      initial={source === null ? null : newNoteForm({ id, content: source })}
      loadFailed={item.isError ? () => void item.refetch() : undefined}
      blocked={online ? undefined : "Needs a connection"}
      save={(fields) => convert.mutateAsync({ id, fields })}
      onClose={onClose}
    />
  );
}
