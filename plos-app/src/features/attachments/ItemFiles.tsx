"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { notify } from "@/components/ui/toast";
import { apiFetch, refreshAfter } from "@/lib/query";
import { AttachFiles } from "./AttachFiles";
import { TextInFile } from "./TextInFile";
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
  /** Whether a file isn't attached yet, so leaving has to ask, and whether one failed. */
  onBusyChange: (busy: boolean, failed: boolean) => void;
}) {
  const client = useQueryClient();
  const refresh = () => refreshAfter(client, "noteId" in parent ? "notes" : "inbox");
  const queue = useFileQueue({ parent, saved: files.length, onAttached: () => void refresh() });
  // Files whose text is being corrected and isn't saved yet.
  const [correcting, setCorrecting] = React.useState<ReadonlySet<string>>(new Set());
  const onTextDirty = React.useCallback((id: string, dirty: boolean) => {
    setCorrecting((now) => {
      if (now.has(id) === dirty) return now;
      const next = new Set(now);
      if (dirty) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  const busy = queue.pending || correcting.size > 0;
  const failed = queue.files.some((f) => f.status === "failed");
  React.useEffect(() => {
    onBusyChange(busy, failed);
    return () => onBusyChange(false, false);
  }, [busy, failed, onBusyChange]);

  return (
    <AttachFiles
      queue={queue}
      saved={files}
      belowSaved={(file) => (
        <TextInFile key={file.id} file={file} refresh={refresh} onDirtyChange={onTextDirty} />
      )}
      onRemoveSaved={async (file) => {
        await apiFetch(`/api/attachments/${file.id}`, { method: "DELETE" });
        queue.forget(file.id);
        notify(`Removed '${file.name}'`);
        await refresh();
      }}
    />
  );
}
