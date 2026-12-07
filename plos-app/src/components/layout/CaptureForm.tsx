"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { notify } from "@/components/ui/toast";
import { ApiError, apiFetch, newIdempotencyKey } from "@/lib/query";

/**
 * Quick capture (DESIGN §7.2–§7.3). Saves a title-only task, which lands in
 * the Tasks inbox view; the dedicated Inbox (PRD §7.7) replaces this in Phase 6.
 * One idempotency key per capture, so a retry never creates a duplicate.
 */
export function CaptureForm({ onDone }: { onDone: () => void }) {
  const client = useQueryClient();
  const [title, setTitle] = React.useState("");
  const [error, setError] = React.useState<string | undefined>();
  const [notice, setNotice] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const key = React.useRef(newIdempotencyKey());

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const text = title.trim();
    if (!text) {
      setError("Type what you want to capture.");
      return;
    }
    setError(undefined);
    setNotice(null);
    setBusy(true);
    try {
      await apiFetch("/api/tasks", {
        method: "POST",
        body: { title: text },
        idempotencyKey: key.current,
      });
      key.current = newIdempotencyKey();
      setTitle("");
      await client.invalidateQueries({ queryKey: ["tasks"] });
      notify("Captured to Tasks");
      onDone();
    } catch (err) {
      if (err instanceof ApiError && err.fields?.title) setError(err.fields.title);
      else setNotice(err instanceof ApiError ? err.message : "Couldn't capture. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      {notice ? <Notice tone="danger">{notice}</Notice> : null}
      <Field label="What's on your mind?" error={error}>
        {(p) => (
          <Input
            {...p}
            value={title}
            maxLength={200}
            autoComplete="off"
            placeholder="e.g. Call the bank about the loan"
            onChange={(e) => {
              setTitle(e.target.value);
              if (error) setError(undefined);
            }}
          />
        )}
      </Field>
      <div className="flex justify-end">
        <Button type="submit" loading={busy}>
          Capture
        </Button>
      </div>
    </form>
  );
}
