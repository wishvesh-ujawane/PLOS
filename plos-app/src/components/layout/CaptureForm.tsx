"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { DiscardDialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { useIdempotencyKeys } from "@/components/ui/use-dialog-save";
import { useDiscardGuard } from "@/components/ui/use-unsaved-guard";
import { AttachFiles } from "@/features/attachments/AttachFiles";
import { captureText } from "@/features/attachments/rules";
import { useFileQueue } from "@/features/attachments/use-file-queue";
import { submitOnEnter } from "./submit-on-enter";
import { useDictation } from "./use-dictation";
import { VoiceInput } from "./VoiceInput";
import { notify } from "@/components/ui/toast";
import { appendSpoken } from "@/lib/dictation";
import { ApiError, apiFetch, refreshAfter } from "@/lib/query";

/**
 * Quick capture (DESIGN §7.2–§7.3, PRD FR-INB-01, FR-BRD-09): the capture sheet
 * and popover, and `inline` for the Board's one-line box. Saves to the Inbox for
 * sorting later. The box grows for a long paste. With a keyboard Enter saves and
 * Shift+Enter breaks a line; on a touch keyboard Enter breaks the line (`submitOnEnter`).
 * A retry of the same text never creates a duplicate (API §3.6).
 * Photos and PDFs go up after the item is saved (B-02); one that fails stays here to be
 * tried again, and the box stays open.
 */
export function CaptureForm({
  onDone,
  onDirtyChange,
  inline = false,
}: {
  onDone?: () => void;
  /**
   * `dirty`: something typed or chosen isn't saved yet, for the discard question;
   * `files`: a file is among it.
   */
  onDirtyChange?: (dirty: boolean, files: boolean) => void;
  inline?: boolean;
}) {
  const client = useQueryClient();
  const [text, setText] = React.useState("");
  const [error, setError] = React.useState<string | undefined>();
  const [busy, setBusy] = React.useState(false);
  const keyFor = useIdempotencyKeys();
  // What the box holds by the time the files are up.
  const latestText = React.useRef(text);
  React.useLayoutEffect(() => {
    latestText.current = text;
  });

  const queue = useFileQueue({
    onAttached: () => void refreshAfter(client, "inbox"),
    onNothingLeft: () => {
      notify("Captured to Inbox");
      queue.tidy();
      if (!latestText.current.trim() && !queue.hasFiles()) onDone?.();
    },
  });

  const report = React.useEffectEvent((dirty: boolean, files: boolean) =>
    onDirtyChange?.(dirty, files),
  );
  React.useEffect(() => {
    report(text.trim() !== "" || queue.pending, queue.pending);
  }, [text, queue.pending]);
  // A closed box keeps nothing, so it has nothing left to ask about.
  React.useEffect(() => () => report(false, false), []);

  // The popover and the sheet ask before they let go of a file; the Board's box asks here.
  const guard = useDiscardGuard({
    open: inline,
    dirty: inline && queue.pending,
    onOpenChange: () => queue.clear(),
  });

  function change(next: string) {
    setText(next);
    setError(undefined);
  }

  const voice = useDictation((words) => {
    setText((cur) => appendSpoken(cur, words));
    setError(undefined);
  });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    // Words still being heard would be left behind; Enter still submits while saving.
    if (voice.listening || busy || queue.preparing) return;
    const names = queue.waitingNames();
    if (!text.trim() && names.length === 0) {
      setError("Type what you want to capture.");
      return;
    }
    setError(undefined);
    setBusy(true);
    try {
      const body = { content: captureText(text, names) };
      const item = await apiFetch<{ id: string }>("/api/inbox", {
        method: "POST",
        body,
        idempotencyKey: keyFor(body),
      });
      keyFor.reset();
      // Keep anything typed while this capture was saving.
      setText((cur) => (cur === text ? "" : cur));
      void refreshAfter(client, "inbox");
      // The files that are ready now; `onNothingLeft` finishes once they are up.
      if (queue.waitingNames().length > 0) {
        await queue.send({ inboxItemId: item.id });
        return;
      }
      notify("Captured to Inbox");
      if (!queue.hasFiles()) onDone?.();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? (err.fields?.content ?? err.message)
          : "Couldn't capture. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  const waiting = voice.listening || queue.preparing;
  const field = (onPaste: (event: React.ClipboardEvent) => void) => (
    <Field label={inline ? "Capture to Inbox" : "What's on your mind?"} error={error}>
      {(p) => (
        // No `maxLength`: it would silently cut a long paste; the server says so instead.
        <Textarea
          {...p}
          rows={1}
          value={text}
          autoComplete="off"
          placeholder={
            inline ? "Add a thought, task or idea…" : "e.g. Call the bank about the loan"
          }
          onChange={(e) => change(e.target.value)}
          onKeyDown={submitOnEnter}
          onPaste={onPaste}
        />
      )}
    </Field>
  );
  // Only after the item is saved is a file uploaded, so a failed one has its item.
  const notUploaded = queue.files.some((f) => f.status === "failed") ? (
    <Notice tone="attention">Saved to the Inbox, but a file wasn&apos;t uploaded.</Notice>
  ) : null;

  return (
    <>
      <AttachFiles queue={queue} iconOnly>
        {({ button, list, onPaste }) =>
          inline ? (
            <form onSubmit={submit} noValidate className="space-y-2">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">{field(onPaste)}</div>
                {/* Level with the input: the label's line above it. */}
                <div className="mt-6 flex gap-1">
                  {button}
                  <Button type="submit" loading={busy} disabled={waiting}>
                    Save
                  </Button>
                </div>
              </div>
              {notUploaded}
              {list}
              <VoiceInput voice={voice} />
            </form>
          ) : (
            <form onSubmit={submit} noValidate className="space-y-3">
              {field(onPaste)}
              {notUploaded}
              {list}
              <VoiceInput voice={voice} />
              <div className="flex items-center gap-2">
                {button}
                <Button type="submit" loading={busy} disabled={waiting} className="ml-auto">
                  Capture
                </Button>
              </div>
            </form>
          )
        }
      </AttachFiles>
      <DiscardDialog
        open={guard.question.open}
        onOpenChange={(open) => !open && guard.question.keep()}
        onDiscard={guard.question.discard}
      />
    </>
  );
}
