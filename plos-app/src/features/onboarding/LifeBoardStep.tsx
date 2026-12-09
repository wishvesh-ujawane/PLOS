"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { FileDrop } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { SkeletonRegion } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/query";
import {
  discardImport,
  useLifeBoardConfirm,
  useLifeBoardUpload,
  type LifeBoardPreview,
} from "./use-onboarding";

/** Photos are removed in the browser before upload, so the file itself may be larger. */
const PICK_MAX = 20 * 1024 * 1024;

const LABELS: Array<[keyof LifeBoardPreview["counts"], string, string]> = [
  ["pillars", "pillar", "pillars"],
  ["focus", "90-day focus", "90-day focus"],
  ["journalDays", "journal day", "journal days"],
  ["visions", "vision", "visions"],
  ["projects", "project", "projects"],
  ["inbox", "inbox item", "inbox items"],
  ["reviews", "weekly check", "weekly checks"],
];

const summary = (counts: LifeBoardPreview["counts"]) =>
  LABELS.filter(([key]) => counts[key] > 0)
    .map(([key, one, many]) => `${counts[key]} ${counts[key] === 1 ? one : many}`)
    .join(", ");

const message = (err: unknown) =>
  err instanceof ApiError ? err.message : "Couldn't upload. Check your connection and try again.";

/** Step 2: the Life-Board JSON backup → preview → import (PRD FR-ONB-02). */
export function LifeBoardStep({ onDone }: { onDone: () => void }) {
  const upload = useLifeBoardUpload();
  const confirm = useLifeBoardConfirm();
  const [file, setFile] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState<LifeBoardPreview | null>(null);
  const [result, setResult] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [discarding, setDiscarding] = React.useState(false);

  async function pick(picked: File) {
    setError(null);
    setFile(picked.name);
    try {
      setPreview(await upload.mutateAsync(picked));
    } catch (err) {
      setError(`${picked.name}: ${message(err)}`);
    }
  }

  async function apply() {
    if (!preview) return;
    setError(null);
    try {
      const res = await confirm.mutateAsync(preview.id);
      const added = summary(res.created);
      setResult(added ? `Imported ${added}.` : "Everything in this backup is already in PLOS.");
      setPreview(null);
      onDone();
    } catch (err) {
      setError(message(err));
    }
  }

  async function startOver() {
    if (discarding) return;
    setDiscarding(true);
    if (preview) await discardImport(preview.id);
    setPreview(null);
    setFile(null);
    setDiscarding(false);
  }

  if (result) return <Notice tone="success">{result}</Notice>;

  return (
    <div className="space-y-4">
      <p className="text-body text-ink-muted">
        In the Life-Board, choose <strong>Export backup</strong>, then pick that file here. Your
        areas, focus, journal, visions, projects, lists and past weekly checks come across.
      </p>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {!preview ? (
        <FileDrop
          label="Life-Board backup"
          accept=".json,application/json"
          acceptLabel="JSON"
          maxBytes={PICK_MAX}
          onFile={(f) => void pick(f)}
        />
      ) : (
        <div className="space-y-3">
          <p className="text-body text-ink">
            <strong>{file}</strong> has {summary(preview.counts) || "nothing to import"}.
          </p>
          {preview.notices.map((n) => (
            <Notice key={n} tone="neutral">
              {n}
            </Notice>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void apply()} loading={confirm.isPending}>
              Import
            </Button>
            <Button variant="secondary" loading={discarding} onClick={() => void startOver()}>
              Choose another file
            </Button>
          </div>
        </div>
      )}
      {upload.isPending ? <SkeletonRegion label="Reading the backup" /> : null}
    </div>
  );
}
