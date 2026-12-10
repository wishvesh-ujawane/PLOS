"use client";

import * as React from "react";
import { Archive } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Notice } from "@/components/ui/notice";
import { SkeletonRegion } from "@/components/ui/skeleton";
import { notify } from "@/components/ui/toast";
import { ApiError } from "@/lib/query";
import { useArchivedSessions, useSessionMutations } from "./use-chat";

/**
 * Archived chats (F2): chats you archived, and chats unused for 120 days
 * (pinned ones excepted). They're kept; Restore puts one back in the list.
 */
export function ArchivedChats({ onRestored }: { onRestored: (id: string) => void }) {
  const [open, setOpen] = React.useState(false);
  const archived = useArchivedSessions(open);
  const { update } = useSessionMutations();
  const [restoring, setRestoring] = React.useState<string | null>(null);

  async function restore(id: string) {
    setRestoring(id);
    try {
      await update.mutateAsync({ id, input: { archived: false } });
      notify("Chat restored");
      setOpen(false);
      onRestored(id);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : "Couldn't restore it. Try again.");
    } finally {
      setRestoring(null);
    }
  }

  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        <Archive aria-hidden="true" />
        Archived chats
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Archived chats"
        description="Chats you archived, and chats not used for 120 days (pinned chats stay). Nothing is deleted."
      >
        {archived.isError ? (
          <Notice tone="danger">Couldn&apos;t load archived chats. Try again.</Notice>
        ) : !archived.data ? (
          <SkeletonRegion label="Loading archived chats" lines={3} />
        ) : archived.data.length === 0 ? (
          <p className="text-body text-ink-muted">No archived chats.</p>
        ) : (
          <ul aria-label="Archived chats" className="max-h-[60vh] overflow-y-auto">
            {archived.data.map((s) => (
              <li
                key={s.id}
                className="flex items-center justify-between gap-2 border-t border-line py-2 first:border-t-0"
              >
                <p className="min-w-0 truncate text-body">{s.title}</p>
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={`Restore '${s.title}'`}
                  loading={restoring === s.id}
                  onClick={() => void restore(s.id)}
                >
                  Restore
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Dialog>
    </>
  );
}
