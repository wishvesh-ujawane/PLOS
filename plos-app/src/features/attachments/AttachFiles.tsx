"use client";

import * as React from "react";
import { Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Notice } from "@/components/ui/notice";
import { IconButton } from "@/components/ui/tooltip";
import { ApiError } from "@/lib/query";
import { cn } from "@/lib/utils";
import { QueuedRow, SavedRow } from "./FileRows";
import { useFilesEnabled } from "./files-enabled";
import { ACCEPT } from "./rules";
import type { Attachment } from "./upload";
import type { FileQueue } from "./use-file-queue";

interface Parts {
  /** "Add file", or `null` where files can't be kept. */
  button: React.ReactNode;
  /** The files, or `null` while there are none. */
  list: React.ReactNode;
  /** For a capture text box: a pasted screenshot is added; pasted text stays text. */
  onPaste: (event: React.ClipboardEvent) => void;
}

const carriesFiles = (event: React.DragEvent) => event.dataTransfer.types.includes("Files");

/**
 * Files of one item (DESIGN §8.34): "Add file", drag and drop, pasting, and the list
 * with its progress. `children` places the parts inside a form; without it the list is
 * followed by the button.
 */
export function AttachFiles({
  queue,
  saved = [],
  onRemoveSaved,
  belowSaved,
  iconOnly = false,
  children,
}: {
  queue: FileQueue;
  saved?: Attachment[];
  onRemoveSaved?: (file: Attachment) => Promise<void>;
  /** Shown under each saved file: its text. */
  belowSaved?: (file: Attachment) => React.ReactNode;
  iconOnly?: boolean;
  children?: (parts: Parts) => React.ReactNode;
}) {
  const enabled = useFilesEnabled();
  const box = React.useRef<HTMLDivElement>(null);
  const input = React.useRef<HTMLInputElement>(null);
  const addRef = React.useRef<HTMLButtonElement>(null);
  const [over, setOver] = React.useState(false);
  const [removing, setRemoving] = React.useState<Attachment | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const savedIds = new Set(saved.map((f) => f.id));
  const queued = queue.files.filter((f) => !savedIds.has(f.attachmentId ?? ""));

  const rows = () => [...(box.current?.querySelectorAll<HTMLElement>("ul > li") ?? [])];

  // After a row is removed the focus goes to the one now in its place, else the one
  // before, else "Add file".
  const focusRow = React.useRef<number | null>(null);
  React.useEffect(() => {
    const index = focusRow.current;
    if (index === null || removing) return;
    focusRow.current = null;
    // After a closing dialog has tried to give the focus back to the removed button.
    window.setTimeout(() => {
      const left = rows();
      const row = left[Math.min(index, left.length - 1)];
      (row?.querySelector<HTMLElement>("a, button:not([disabled])") ?? addRef.current)?.focus();
    }, 0);
  });

  // A button that goes with an upload's progress ("Try again") must not drop the focus.
  const focused = React.useRef<Element | null>(null);
  React.useLayoutEffect(() => {
    const last = focused.current;
    if (!last || last.isConnected || focusRow.current !== null) return;
    focused.current = null;
    if (document.activeElement === document.body) {
      (box.current?.querySelector<HTMLElement>("ul") ?? addRef.current)?.focus();
    }
  });

  async function removeSaved(file: Attachment) {
    setBusy(true);
    setError(null);
    try {
      await onRemoveSaved?.(file);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't remove the file. Try again.");
      focusRow.current = null;
    } finally {
      setBusy(false);
      setRemoving(null);
    }
  }

  const choose = () => input.current?.click();
  const button = enabled ? (
    <>
      {iconOnly ? (
        <IconButton ref={addRef} type="button" label="Add file" onClick={choose}>
          <Paperclip aria-hidden="true" />
        </IconButton>
      ) : (
        <Button ref={addRef} type="button" variant="ghost" size="sm" onClick={choose}>
          <Paperclip aria-hidden="true" />
          Add file
        </Button>
      )}
      <input
        ref={input}
        type="file"
        multiple
        accept={ACCEPT}
        hidden
        onChange={(e) => {
          if (e.target.files) queue.add(Array.from(e.target.files));
          // So that the same file can be chosen again.
          e.target.value = "";
        }}
      />
    </>
  ) : null;

  const count = saved.length + queued.length;
  const list =
    count > 0 || queue.problems.length > 0 || error ? (
      <div className="space-y-2">
        {queue.problems.length > 0 ? (
          <Notice tone="danger">
            {queue.problems.map((problem) => (
              <p key={problem} className="wrap-anywhere">
                {problem}
              </p>
            ))}
          </Notice>
        ) : null}
        {error ? <Notice tone="danger">{error}</Notice> : null}
        {count > 0 ? (
          <ul aria-label="Files" tabIndex={-1} className="outline-none">
            {saved.map((file, index) => (
              <SavedRow
                key={file.id}
                file={file}
                below={belowSaved?.(file)}
                {...(onRemoveSaved
                  ? {
                      onRemove: () => {
                        focusRow.current = index;
                        setRemoving(file);
                      },
                    }
                  : {})}
              />
            ))}
            {queued.map((file, index) => (
              <QueuedRow
                key={file.key}
                file={file}
                onRetry={() => queue.retry(file.key)}
                onRemove={() => {
                  focusRow.current = saved.length + index;
                  queue.remove(file.key);
                }}
              />
            ))}
          </ul>
        ) : null}
      </div>
    ) : null;

  const onPaste = (event: React.ClipboardEvent) => {
    const { files } = event.clipboardData;
    if (!enabled || files.length === 0 || event.clipboardData.getData("text/plain")) return;
    event.preventDefault();
    queue.add(Array.from(files));
  };

  return (
    <>
      <div
        ref={box}
        onFocus={(e) => (focused.current = e.target)}
        onDragOver={(e) => {
          if (!enabled || !carriesFiles(e)) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
        }}
        onDrop={(e) => {
          if (!enabled || !carriesFiles(e)) return;
          e.preventDefault();
          setOver(false);
          queue.add(Array.from(e.dataTransfer.files));
        }}
        className={cn(
          "rounded-md",
          over && "outline-2 outline-offset-4 outline-dashed outline-accent",
        )}
      >
        {children ? (
          children({ button, list, onPaste })
        ) : (
          <div className="space-y-2">
            {list}
            {button}
          </div>
        )}
        <p role="status" className="sr-only">
          {queue.said}
        </p>
      </div>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (open || busy) return;
          focusRow.current = null;
          setRemoving(null);
        }}
        title={`Remove '${removing?.name ?? ""}'?`}
        description="This can't be undone."
        confirmLabel="Remove"
        loading={busy}
        onConfirm={() => removing && void removeSaved(removing)}
      />
    </>
  );
}
