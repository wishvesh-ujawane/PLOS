"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { notify } from "@/components/ui/toast";
import { apiFetch, refreshAfter } from "@/lib/query";
import { AttachFiles } from "./AttachFiles";
import type { Attachment, Parent } from "./upload";
import { useFileQueue } from "./use-file-queue";

/** The files of a saved item, in its detail: added ones upload at once. */
export function ItemFiles({
  parent,
  files,
  onBusyChange,
}: {
  parent: Parent;
  files: Attachment[];
  /** Whether a file isn't attached yet, so leaving has to ask. */
  onBusyChange: (busy: boolean) => void;
}) {
  const client = useQueryClient();
  const refresh = () => refreshAfter(client, "noteId" in parent ? "notes" : "inbox");
  const queue = useFileQueue({ parent, saved: files.length, onAttached: () => void refresh() });
  const { pending } = queue;
  React.useEffect(() => {
    onBusyChange(pending);
    return () => onBusyChange(false);
  }, [pending, onBusyChange]);

  return (
    <AttachFiles
      queue={queue}
      saved={files}
      onRemoveSaved={async (file) => {
        await apiFetch(`/api/attachments/${file.id}`, { method: "DELETE" });
        queue.forget(file.id);
        notify(`Removed '${file.name}'`);
        await refresh();
      }}
    />
  );
}
