"use client";

import * as React from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, ScanText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SkeletonRegion } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/states";
import { ApiError, apiFetch } from "@/lib/query";
import { PDF_PAGE_LIMIT } from "@/lib/validations/attachment";
import { TextCorrection } from "./TextCorrection";
import { textNote } from "./text-state";
import type { Attachment, AttachmentDetail } from "./upload";

/** While a PDF is being read, the row looks again a few times, not for ever. */
const CHECK_AFTER_MS = [2_000, 3_000, 5_000, 10_000, 20_000];
/** The AI may take a while with a large picture. */
const READ_LIMIT_MS = 150_000;

/**
 * The text of one saved file (DESIGN §8.34, FR-ATT-05..07): how reading it went,
 * "Read the text" for a picture, and the text itself, closed until asked for.
 */
export function TextInFile({
  file,
  refresh,
  onDirtyChange,
}: {
  file: Attachment;
  /** Loads the item's files again after the text changed. */
  refresh: () => Promise<unknown>;
  onDirtyChange: (id: string, dirty: boolean) => void;
}) {
  const client = useQueryClient();
  // A new key when the item's data says the text was read since, so an old answer isn't shown.
  const textKey = React.useMemo(() => ["attachments", file.id, "text"], [file.id]);
  const [open, setOpen] = React.useState(false);
  // Once opened it stays rendered, so closing it keeps a correction being typed.
  const [opened, setOpened] = React.useState(false);
  const detail = useQuery({
    queryKey: [...textKey, file.textStatus],
    queryFn: () => apiFetch<AttachmentDetail>(`/api/attachments/${file.id}`),
    enabled: opened,
    // The editor below must not go away, and lose what is typed, while a newer answer loads.
    placeholderData: keepPreviousData,
  });
  const isPdf = file.contentType === "application/pdf";
  // The item's data is loaded once; while a PDF is being read, the newer answer counts.
  const state = file.textStatus === "NONE" && detail.data ? detail.data : file;
  const reading = isPdf && state.textStatus === "NONE";

  const [checks, setChecks] = React.useState(0);
  const { refetch } = detail;
  React.useEffect(() => {
    const wait = CHECK_AFTER_MS[checks];
    if (!reading || wait === undefined) return;
    const timer = window.setTimeout(() => void refetch().then(() => setChecks(checks + 1)), wait);
    return () => window.clearTimeout(timer);
  }, [reading, checks, refetch]);

  const [sending, setSending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const summary = React.useRef<HTMLElement>(null);
  const button = React.useRef<HTMLButtonElement>(null);
  const justRead = React.useRef(false);
  // After a read the focus goes to the text, or back to the button when there is none.
  React.useEffect(() => {
    if (!justRead.current || sending) return;
    justRead.current = false;
    (summary.current ?? button.current)?.focus();
  });

  async function readPicture() {
    setSending(true);
    setError(null);
    try {
      await apiFetch(`/api/attachments/${file.id}/read-text`, {
        method: "POST",
        signal: AbortSignal.timeout(READ_LIMIT_MS),
      });
      justRead.current = true;
      setOpen(true);
      setOpened(true);
      await client.invalidateQueries({ queryKey: textKey });
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't read the picture. Try again.");
    } finally {
      setSending(false);
    }
  }

  const note = textNote(state, isPdf, checks < CHECK_AFTER_MS.length);
  const hintId = React.useId();
  if (!note && !state.hasText && !file.canReadText) return null;
  return (
    <div className="space-y-1.5 pb-3 text-small text-ink-muted tablet:pl-14">
      <p role="status" className={note ? undefined : "sr-only"}>
        {sending ? "Reading the text…" : note}
      </p>
      {state.textPartial && state.textStatus === "DONE" ? (
        <p>Only the first {PDF_PAGE_LIMIT} pages were read.</p>
      ) : null}
      {file.canReadText && !state.hasText ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Button
            ref={button}
            type="button"
            variant="secondary"
            size="sm"
            loading={sending}
            aria-describedby={hintId}
            onClick={() => void readPicture()}
          >
            <ScanText aria-hidden="true" />
            Read the text
            <span className="sr-only"> in {file.name}</span>
          </Button>
          <span id={hintId}>Sends this picture to the AI provider.</span>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : null}
      {state.hasText ? (
        <details
          open={open}
          onToggle={(e) => {
            setOpen(e.currentTarget.open);
            if (e.currentTarget.open) setOpened(true);
          }}
          className="group"
        >
          <summary
            ref={summary}
            className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1 rounded-sm hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent tablet:min-h-8 [&::-webkit-details-marker]:hidden"
          >
            <ChevronRight aria-hidden="true" className="size-4 group-open:rotate-90" />
            Text in this file
            <span className="sr-only">: {file.name}</span>
          </summary>
          {opened ? (
            <div className="border-l border-line pl-3">
              {detail.data && detail.data.text !== null ? (
                <TextCorrection
                  detail={detail.data}
                  refresh={async () => {
                    await client.invalidateQueries({ queryKey: textKey });
                    await refresh();
                  }}
                  onDirtyChange={onDirtyChange}
                />
              ) : detail.isError ? (
                <ErrorState
                  message="Couldn't load the text. Your data is safe. Try again."
                  onRetry={() => void detail.refetch()}
                />
              ) : detail.isFetching ? (
                <SkeletonRegion label="Loading text" lines={3} />
              ) : (
                <p>This file has no text.</p>
              )}
            </div>
          ) : null}
        </details>
      ) : null}
    </div>
  );
}
