"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Download } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field, FileDrop } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { ApiError } from "@/lib/query";
import { EXPORT_URL, useDeleteAccount, useRestore } from "./use-data";

/** What the server takes; a larger JSON file is compressed here first. */
const UPLOAD_MAX = 4 * 1024 * 1024;
const RESTORE_MAX = 40 * 1024 * 1024;

/** The file to upload: as it is when it fits, else gzipped. Null when it's too large even then. */
async function toUpload(file: File): Promise<File | null> {
  if (file.size <= UPLOAD_MAX) return file;
  if (file.name.toLowerCase().endsWith(".gz")) return null;
  const packed = await new Response(
    file.stream().pipeThrough(new CompressionStream("gzip")),
  ).blob();
  return packed.size <= UPLOAD_MAX ? new File([packed], `${file.name}.gz`) : null;
}

const message = (err: unknown) =>
  err instanceof ApiError
    ? err.message
    : "Something went wrong. Check your connection and try again.";

/** Settings → Data and Account (DESIGN §14.13; PRD FR-DAT-01..03). */
export function DataSettings() {
  return (
    <div className="mx-auto max-w-[960px] space-y-6">
      <PageHeader
        back={{ href: "/settings", label: "All settings" }}
        title="Data & account"
        description="Export everything, restore a backup, or delete your account."
      />
      <ExportCard />
      <RestoreCard />
      <DangerZone />
    </div>
  );
}

function ExportCard() {
  return (
    <Card as="section" aria-labelledby="export-heading">
      <CardHeader>
        <CardTitle as="h2" id="export-heading">
          Export
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-body text-ink-muted">
          Download everything PLOS holds about you as one JSON file (compressed as .json.gz when
          it&apos;s large). Passwords, sign-in tokens and device keys aren&apos;t included.
        </p>
        <a href={EXPORT_URL} download className={buttonVariants({ variant: "secondary" })}>
          <Download aria-hidden="true" />
          Download my data
        </a>
      </CardContent>
    </Card>
  );
}

/** Typed confirmation (DESIGN §14.13 danger zone): the action unlocks after the word is typed. */
function TypedConfirm({
  open,
  onOpenChange,
  title,
  description,
  word,
  actionLabel,
  loading,
  error,
  onConfirm,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  word: string;
  actionLabel: string;
  loading: boolean;
  error: string | null;
  onConfirm: () => void;
  children?: React.ReactNode;
}) {
  const [typed, setTyped] = React.useState("");
  const [problem, setProblem] = React.useState<string | null>(null);
  // Each opening starts empty, so the word is typed again every time.
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setTyped("");
      setProblem(null);
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      role="alertdialog"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            loading={loading}
            onClick={() => {
              if (typed.trim() !== word) {
                setProblem(`Type ${word} to confirm.`);
                return;
              }
              onConfirm();
            }}
          >
            {actionLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {children}
        <Field label={`Type ${word} to confirm`} {...(problem ? { error: problem } : {})}>
          {(control) => (
            <Input
              {...control}
              value={typed}
              autoComplete="off"
              onChange={(e) => setTyped(e.target.value)}
            />
          )}
        </Field>
        {error ? <Notice tone="danger">{error}</Notice> : null}
      </div>
    </Dialog>
  );
}

function RestoreCard() {
  const restore = useRestore();
  const [file, setFile] = React.useState<File | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [packing, setPacking] = React.useState(false);
  const [done, setDone] = React.useState<{ items: number; picturesLeftOut: number } | null>(null);

  async function confirm() {
    if (!file) return;
    setError(null);
    try {
      setPacking(true);
      const upload = await toUpload(file).finally(() => setPacking(false));
      if (!upload) {
        setError("This file is too large to restore here, even compressed. The limit is 4 MB.");
        return;
      }
      const res: { restoredCounts: Record<string, number>; picturesLeftOut?: number } =
        await restore.mutateAsync(upload);
      setDone({
        items: Object.values(res.restoredCounts).reduce((n, c) => n + c, 0),
        picturesLeftOut: res.picturesLeftOut ?? 0,
      });
      setFile(null);
    } catch (err) {
      setError(message(err));
    }
  }

  return (
    <Card as="section" aria-labelledby="restore-heading">
      <CardHeader>
        <CardTitle as="h2" id="restore-heading">
          Restore
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-body text-ink-muted">
          Replace everything in PLOS with an export file (.json or .json.gz) from this version or a
          recent one. It all happens at once, or nothing changes. Your other devices are signed out.
        </p>
        {done !== null ? (
          <Notice tone="success">Restored {done.items.toLocaleString("en-IN")} items.</Notice>
        ) : null}
        {done && done.picturesLeftOut > 0 ? (
          <Notice tone="attention">
            {done.picturesLeftOut === 1
              ? "1 vision picture belongs to another account, so it was left out. "
              : `${done.picturesLeftOut} vision pictures belong to another account, so they were left out. `}
            Add {done.picturesLeftOut === 1 ? "it" : "them"} again on the Vision board.
          </Notice>
        ) : null}
        <FileDrop
          label="Export file"
          accept=".json,.gz,application/json,application/gzip"
          acceptLabel="JSON or JSON.GZ"
          maxBytes={RESTORE_MAX}
          onFile={(f) => {
            setDone(null);
            setError(null);
            setFile(f);
          }}
        />
        <TypedConfirm
          open={file !== null}
          onOpenChange={(open) => !open && setFile(null)}
          title="Replace all your data?"
          description="Everything in PLOS now is replaced by this file, so what you've deleted since it was made comes back. Photos and PDFs added since are removed after a day, and deleted ones can't be recovered. This can't be undone."
          word="RESTORE"
          actionLabel="Restore"
          loading={packing || restore.isPending}
          error={error}
          onConfirm={() => void confirm()}
        >
          <p className="text-body">
            File: <strong>{file?.name}</strong>
          </p>
        </TypedConfirm>
      </CardContent>
    </Card>
  );
}

function DangerZone() {
  const router = useRouter();
  const remove = useDeleteAccount();
  const [open, setOpen] = React.useState(false);
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [filesLeft, setFilesLeft] = React.useState(false);

  async function confirm() {
    setError(null);
    try {
      const deleted = await remove.mutateAsync(password);
      // Said on this page: the next one is the sign-in form.
      if (deleted.filesLeft) {
        setOpen(false);
        setFilesLeft(true);
      } else router.replace("/login");
    } catch (err) {
      setError(
        err instanceof ApiError && err.fields?.password ? err.fields.password : message(err),
      );
    }
  }

  return (
    <section aria-labelledby="danger-heading" className="space-y-3 border-t border-line pt-4">
      <h2 id="danger-heading" className="text-heading font-semibold">
        Danger zone
      </h2>
      <p className="text-body text-ink-muted">
        Delete your account and everything in it, including pictures. Download your data first if
        you want to keep it.
      </p>
      {filesLeft ? (
        <Notice
          tone="attention"
          role="alert"
          action={
            <Button variant="secondary" size="sm" onClick={() => router.replace("/login")}>
              Close
            </Button>
          }
        >
          Your account and data are deleted, but some photos or PDFs are still in Storage. Delete
          them in Supabase, under Storage.
        </Notice>
      ) : (
        <Button variant="destructive-ghost" onClick={() => setOpen(true)}>
          Delete my account
        </Button>
      )}
      <TypedConfirm
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) {
            setPassword("");
            setError(null);
          }
        }}
        title="Delete your account?"
        description="All your data is deleted for good. This can't be undone."
        word="DELETE"
        actionLabel="Delete account"
        loading={remove.isPending}
        error={error}
        onConfirm={() => void confirm()}
      >
        <Field label="Password">
          {(control) => (
            <Input
              {...control}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
        </Field>
      </TypedConfirm>
    </section>
  );
}
