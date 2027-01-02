"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { useIdempotencyKeys } from "@/components/ui/use-dialog-save";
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
 */
export function CaptureForm({
  onDone,
  onDirtyChange,
  inline = false,
}: {
  onDone?: () => void;
  /** Whether something typed isn't saved yet, for the sheet's discard question. */
  onDirtyChange?: (dirty: boolean) => void;
  inline?: boolean;
}) {
  const client = useQueryClient();
  const [text, setText] = React.useState("");
  const [error, setError] = React.useState<string | undefined>();
  const [busy, setBusy] = React.useState(false);
  const keyFor = useIdempotencyKeys();

  function change(next: string) {
    setText(next);
    setError(undefined);
    onDirtyChange?.(next.trim() !== "");
  }

  const voice = useDictation((words) => {
    setText((cur) => appendSpoken(cur, words));
    setError(undefined);
    onDirtyChange?.(true);
  });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    // Words still being heard would be left behind; Enter still submits while saving.
    if (voice.listening || busy) return;
    if (!text.trim()) {
      setError("Type what you want to capture.");
      return;
    }
    setError(undefined);
    setBusy(true);
    try {
      const body = { content: text };
      await apiFetch("/api/inbox", { method: "POST", body, idempotencyKey: keyFor(body) });
      keyFor.reset();
      // Keep anything typed while this capture was saving.
      setText((cur) => (cur === text ? "" : cur));
      onDirtyChange?.(false);
      notify("Captured to Inbox");
      onDone?.();
      void refreshAfter(client, "inbox");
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

  const field = (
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
        />
      )}
    </Field>
  );
  if (inline) {
    return (
      <form onSubmit={submit} noValidate className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          {field}
          <VoiceInput voice={voice} />
        </div>
        {/* Level with the input: the label's line above it. */}
        <Button type="submit" loading={busy} disabled={voice.listening} className="mt-6">
          Save
        </Button>
      </form>
    );
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      {field}
      <VoiceInput voice={voice} />
      <div className="flex justify-end">
        <Button type="submit" loading={busy} disabled={voice.listening}>
          Capture
        </Button>
      </div>
    </form>
  );
}
