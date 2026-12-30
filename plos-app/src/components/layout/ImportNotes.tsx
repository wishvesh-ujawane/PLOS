"use client";

import * as React from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Notice } from "@/components/ui/notice";
import { inBatches, notesFromFile } from "@/lib/notes-import";
import { ApiError, apiFetch, refreshAfter } from "@/lib/query";

const MAX_FILE_BYTES = 50 * 1024 * 1024;

interface Found {
  notes: string[];
  unread: string[];
}

async function read(files: File[]): Promise<Found> {
  const found: Found = { notes: [], unread: [] };
  for (const file of files) {
    const notes = file.size > MAX_FILE_BYTES ? null : notesFromFile(file.name, await file.text());
    if (notes) for (const note of notes) found.notes.push(note);
    else found.unread.push(file.name);
  }
  return found;
}

/** "Import notes" on the Inbox and the Board (V2 §9.1): count first, then add to Parked. */
export function ImportNotes() {
  const client = useQueryClient();
  const input = React.useRef<HTMLInputElement>(null);
  const [found, setFound] = React.useState<Found | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState<{
    tone: "danger" | "neutral";
    text: string;
    done?: boolean;
  }>();

  const skippedFiles = (unread: string[]) =>
    unread.length > 0 ? ` Couldn't read: ${unread.join(", ")}.` : "";

  async function choose(event: React.ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    // The same file can be chosen again.
    event.target.value = "";
    if (files.length === 0) return;
    setBusy(true);
    setMessage(undefined);
    try {
      const result = await read(files);
      if (result.notes.length > 0) setFound(result);
      else {
        setMessage({
          tone: "danger",
          text: `No notes found.${skippedFiles(result.unread)}`,
        });
      }
    } catch {
      setMessage({ tone: "danger", text: "Couldn't read the files. Try again." });
    } finally {
      setBusy(false);
    }
  }

  async function add({ notes, unread }: Found) {
    setFound(null);
    setBusy(true);
    let added = 0;
    let skipped = 0;
    try {
      for (const items of inBatches(notes)) {
        const result = await apiFetch<{ added: number; skipped: number }>("/api/inbox/import", {
          method: "POST",
          body: { items },
        });
        added += result.added;
        skipped += result.skipped;
        setMessage({ tone: "neutral", text: `Importing… ${added + skipped} of ${notes.length}` });
      }
      setMessage({
        tone: "neutral",
        done: true,
        text: `Added ${added} to Parked. ${skipped} already there.${skippedFiles(unread)}`,
      });
    } catch (err) {
      setMessage({
        tone: "danger",
        text: `${err instanceof ApiError ? err.message : "The import stopped."} ${added} added so far; choose the files again to finish.`,
      });
    } finally {
      await refreshAfter(client, "inbox");
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <input
        ref={input}
        type="file"
        multiple
        accept=".md,.markdown,.txt,.json"
        className="hidden"
        aria-label="Note files to import"
        onChange={(e) => void choose(e)}
      />
      <Button variant="ghost" size="sm" loading={busy} onClick={() => input.current?.click()}>
        <Upload aria-hidden="true" />
        Import notes
      </Button>
      <p className="text-small text-ink-muted">
        Markdown, text or JSON files, including WhatsApp, Google Keep and ChatGPT exports. Unzip
        them first.
      </p>
      {message ? (
        <Notice tone={message.tone}>
          {message.text}{" "}
          {message.done ? (
            <Link href="/inbox?view=PARKED" className="text-accent underline">
              View in Inbox
            </Link>
          ) : null}
        </Notice>
      ) : null}
      <ConfirmDialog
        open={found !== null}
        onOpenChange={(open) => !open && setFound(null)}
        title={`Add ${found?.notes.length ?? 0} to Parked?`}
        description={`They stay searchable and can only be deleted one at a time.${skippedFiles(found?.unread ?? [])}`}
        confirmLabel="Import"
        destructive={false}
        onConfirm={() => {
          if (found) void add(found);
        }}
      />
    </div>
  );
}
