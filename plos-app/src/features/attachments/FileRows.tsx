"use client";

import * as React from "react";
import { FileText, Image as ImageIcon, Trash2, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ListRow } from "@/components/ui/list-row";
import { ProgressBar } from "@/components/ui/progress";
import { IconButton } from "@/components/ui/tooltip";
import { useFileUrl } from "./hooks";
import { formatSize, isPicture } from "./rules";
import type { QueuedFile } from "./state";
import type { Attachment } from "./upload";

function FileIcon({ type }: { type: string }) {
  const Icon = isPicture(type) ? ImageIcon : FileText;
  return (
    <span className="grid size-11 place-items-center text-ink-muted">
      <Icon aria-hidden="true" className="size-5" />
    </span>
  );
}

const named = (text: string) => <span className="wrap-anywhere">{text}</span>;

function statusText(file: QueuedFile): string {
  if (file.status === "preparing") return "Preparing…";
  if (file.status === "waiting") return "Uploads when you save";
  if (file.status === "uploading") return file.progress < 100 ? "Uploading…" : "Finishing…";
  if (file.status === "attached") return "Attached";
  return `Not uploaded. ${file.error ?? ""}`;
}

/** A chosen file that isn't in the item's saved list (yet). */
export function QueuedRow({
  file,
  onRetry,
  onRemove,
}: {
  file: QueuedFile;
  onRetry: () => void;
  onRemove: () => void;
}) {
  // Once every byte is sent the server may already be keeping it: too late to take back.
  const finishing = file.status === "uploading" && file.progress === 100;
  return (
    <ListRow
      leading={<FileIcon type={file.type} />}
      title={named(file.name)}
      secondary={
        <>
          <span>{formatSize(file.size)}</span>
          <span className={file.status === "failed" ? "text-danger" : undefined}>
            {statusText(file)}
          </span>
          {file.status === "failed" ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              aria-label={`Try again: ${file.name}`}
              onClick={onRetry}
            >
              Try again
            </Button>
          ) : null}
          {file.status === "uploading" ? (
            <ProgressBar
              className="w-full"
              value={file.progress}
              label={`Uploading ${file.name}`}
              valueText={`${file.progress}%`}
            />
          ) : null}
        </>
      }
      actions={
        file.status === "attached" || finishing ? null : (
          <IconButton type="button" label={`Remove '${file.name}'`} onClick={onRemove}>
            <X aria-hidden="true" />
          </IconButton>
        )
      }
    />
  );
}

const newTab = { target: "_blank", rel: "noopener noreferrer" } as const;

/** A file the item has: a picture opens large, anything else in a new tab. */
export function SavedRow({
  file,
  onRemove,
  below,
}: {
  file: Attachment;
  onRemove?: () => void;
  /** The file's text, under the row. */
  below?: React.ReactNode;
}) {
  const link = useFileUrl(file.id);
  const [viewing, setViewing] = React.useState(false);
  const picture = isPicture(file.contentType);
  const url = link.data?.url;
  return (
    <>
      <ListRow
        leading={
          picture ? (
            <button
              type="button"
              aria-label={`View '${file.name}'`}
              disabled={!url}
              onClick={() => setViewing(true)}
              className="grid size-11 place-items-center overflow-hidden rounded-sm bg-surface-sunken text-ink-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {url ? (
                // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, not optimisable
                <img src={url} alt="" loading="lazy" className="size-full object-cover" />
              ) : (
                <ImageIcon aria-hidden="true" className="size-5" />
              )}
            </button>
          ) : (
            <FileIcon type={file.contentType} />
          )
        }
        title={
          !picture && url ? (
            // A real link, fetched beforehand, so no pop-up blocker is in the way.
            <a href={url} {...newTab} className="wrap-anywhere text-accent underline">
              {file.name}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : (
            named(file.name)
          )
        }
        secondary={
          <>
            <span>{formatSize(file.sizeBytes)}</span>
            {link.isError ? (
              <>
                <span className="text-danger">Couldn&apos;t open it.</span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void link.refetch()}
                >
                  Try again
                </Button>
              </>
            ) : null}
          </>
        }
        actions={
          onRemove ? (
            <IconButton type="button" label={`Remove '${file.name}'`} onClick={onRemove}>
              <Trash2 aria-hidden="true" />
            </IconButton>
          ) : null
        }
        below={below}
      />
      {viewing && url ? (
        <Dialog
          open
          onOpenChange={setViewing}
          title={file.name}
          footer={
            <a href={url} {...newTab} className={buttonVariants({ variant: "secondary" })}>
              Open full size
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          }
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
          <img src={url} alt={file.name} className="mx-auto max-h-[60dvh] max-w-full" />
        </Dialog>
      ) : null}
    </>
  );
}
