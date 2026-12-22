"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { patchChanged } from "@/components/ui/changed-fields";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Notice } from "@/components/ui/notice";
import { ProgressBar } from "@/components/ui/progress";
import { notify } from "@/components/ui/toast";
import { useFormOnOpen } from "@/features/tasks/TaskForm";
import { formatDay, formatRelativeDay, todayIst } from "@/lib/dates";
import { FOCUS_DAYS, visionDateStage } from "@/lib/focus";
import { ApiError, apiFetch, newIdempotencyKey, queryKeys, refreshAfter } from "@/lib/query";
import { cn } from "@/lib/utils";

interface Focus {
  id: string;
  text: string;
  why: string | null;
  startDate: string;
  endDate: string;
  dayNumber: number;
  ended: boolean;
}

interface Vision {
  id: string;
  title: string;
  icon: string | null;
  imagePath: string | null;
  imageUrl: string | null;
  targetDate: string | null;
}

const FOCUS_KEY = queryKeys.focus();
const VISIONS_KEY = queryKeys.visions();

/** One idempotency key per opening of a dialog, so a retried save is not applied twice. */
function useKeyOnOpen(open: boolean): string {
  const [key, setKey] = React.useState(newIdempotencyKey);
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setKey(newIdempotencyKey());
  }
  return key;
}

function message(err: unknown): string {
  return err instanceof ApiError
    ? err.message
    : "Couldn't save. Check your connection and try again.";
}

/** 90-day Focus card (PRD FR-BRD-05, DESIGN §8.2 focus card). */
export function FocusCard() {
  const client = useQueryClient();
  const focus = useQuery({
    queryKey: FOCUS_KEY,
    queryFn: () => apiFetch<Focus | null>("/api/focus"),
  });
  const [starting, setStarting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function close(f: Focus, status: "COMPLETED" | "ABANDONED") {
    setError(null);
    try {
      await apiFetch(`/api/focus/${f.id}`, { method: "PATCH", body: { status } });
      notify(status === "COMPLETED" ? "Focus completed" : "Focus closed");
      await refreshAfter(client, "focus");
    } catch (err) {
      setError(message(err));
    }
  }

  const f = focus.data;
  return (
    <Card as="section" aria-labelledby="focus-card" className="border-l-[5px] border-l-accent">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle as="h2" id="focus-card">
          90-day Focus
        </CardTitle>
        {f ? (
          <Menu>
            <MenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label="Focus options">
                <MoreHorizontal aria-hidden="true" />
              </Button>
            </MenuTrigger>
            <MenuContent>
              <MenuItem onSelect={() => void close(f, "COMPLETED")}>Mark completed</MenuItem>
              <MenuItem destructive onSelect={() => void close(f, "ABANDONED")}>
                Abandon
              </MenuItem>
            </MenuContent>
          </Menu>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-3">
        {error ? <Notice tone="danger">{error}</Notice> : null}
        {focus.isLoading ? null : f ? (
          <>
            <p className="text-subheading font-semibold">{f.text}</p>
            {f.why ? <p className="text-body text-ink-muted">Why: {f.why}</p> : null}
            <ProgressBar
              value={f.dayNumber}
              max={FOCUS_DAYS}
              label="90-day focus"
              valueText={`Day ${f.dayNumber} of ${FOCUS_DAYS}`}
            />
            <p className="text-small text-ink-muted">
              {f.ended
                ? `Ended ${formatDay(f.endDate)}. Close it and choose what's next.`
                : `Day ${f.dayNumber} of ${FOCUS_DAYS} · ends ${formatDay(f.endDate)}`}
            </p>
          </>
        ) : (
          <div className="space-y-2">
            <p className="text-body text-ink-muted">
              No focus set. Pick one thing to push hard on for the next 90 days.
            </p>
            <Button onClick={() => setStarting(true)}>Set a 90-day focus</Button>
          </div>
        )}
      </CardContent>
      <StartFocusDialog open={starting} onOpenChange={setStarting} />
    </Card>
  );
}

function StartFocusDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const client = useQueryClient();
  const [form, patch] = useFormOnOpen(open, () => ({ text: "", why: "", startDate: todayIst() }));
  const key = useKeyOnOpen(open);
  const [fields, setFields] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);

  async function submit() {
    setSaving(true);
    setFields({});
    try {
      await apiFetch("/api/focus", {
        method: "POST",
        body: form,
        idempotencyKey: key,
      });
      await refreshAfter(client, "focus");
      notify("Focus set");
      onOpenChange(false);
    } catch (err) {
      setFields(
        err instanceof ApiError ? (err.fields ?? { _root: err.message }) : { _root: message(err) },
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Set a 90-day focus"
      dirty={form.text.trim() !== "" || form.why.trim() !== ""}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={saving} onClick={() => void submit()}>
            Start focus
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {fields._root ? <Notice tone="danger">{fields._root}</Notice> : null}
        <Field label="Focus" error={fields.text}>
          {(p) => (
            <Input
              {...p}
              value={form.text}
              maxLength={500}
              onChange={(e) => patch({ text: e.target.value })}
            />
          )}
        </Field>
        <Field label="Why it matters" optional error={fields.why}>
          {(p) => (
            <Textarea {...p} value={form.why} onChange={(e) => patch({ why: e.target.value })} />
          )}
        </Field>
        <Field label="Start date" error={fields.startDate}>
          {(p) => (
            <Input
              {...p}
              type="date"
              value={form.startDate}
              onChange={(e) => patch({ startDate: e.target.value })}
            />
          )}
        </Field>
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Dialog>
  );
}

/** Vision board (PRD FR-BRD-06): icon or image, title, target date. */
export function VisionBoard() {
  const client = useQueryClient();
  const visions = useQuery({
    queryKey: VISIONS_KEY,
    queryFn: () => apiFetch<Vision[]>("/api/visions"),
  });
  const [editing, setEditing] = React.useState<Vision | "new" | null>(null);
  const [deleting, setDeleting] = React.useState<Vision | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const today = todayIst();

  async function run(action: () => Promise<unknown>, done: string) {
    setError(null);
    try {
      await action();
      notify(done);
      await refreshAfter(client, "visions");
    } catch (err) {
      setError(message(err));
    }
  }

  return (
    <Card as="section" aria-labelledby="vision-board">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle as="h2" id="vision-board">
          Vision board
        </CardTitle>
        <Button variant="ghost" size="sm" onClick={() => setEditing("new")}>
          <Plus aria-hidden="true" />
          Add vision
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {error ? <Notice tone="danger">{error}</Notice> : null}
        {(visions.data ?? []).length === 0 ? (
          <p className="text-body text-ink-muted">
            Add the things you&apos;re working towards, with a picture or an emoji.
          </p>
        ) : (
          <ul aria-label="Visions" className="grid grid-cols-2 gap-3 tablet:grid-cols-3">
            {(visions.data ?? []).map((v) => {
              const stage = visionDateStage(v.targetDate, today);
              return (
                <li
                  key={v.id}
                  className="relative overflow-hidden rounded-md border border-line bg-surface"
                >
                  {v.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, not optimisable
                    <img src={v.imageUrl} alt="" className="aspect-video w-full object-cover" />
                  ) : (
                    <div
                      aria-hidden="true"
                      className="grid aspect-video place-items-center bg-surface-sunken text-display"
                    >
                      {v.icon || "✨"}
                    </div>
                  )}
                  <div className="space-y-1 p-2 pr-10">
                    <p className="line-clamp-2 text-body font-semibold">{v.title}</p>
                    {v.targetDate ? (
                      <p
                        className={cn(
                          "text-small",
                          stage ? "font-semibold text-attention" : "text-ink-muted",
                        )}
                      >
                        {stage === "passed" ? "Passed · " : ""}
                        {formatRelativeDay(v.targetDate, today)}
                      </p>
                    ) : null}
                  </div>
                  <div className="absolute bottom-1 right-1">
                    <Menu>
                      <MenuTrigger asChild>
                        <Button variant="ghost" size="icon-sm" aria-label={`More for '${v.title}'`}>
                          <MoreHorizontal aria-hidden="true" />
                        </Button>
                      </MenuTrigger>
                      <MenuContent>
                        <MenuItem onSelect={() => setEditing(v)}>Edit</MenuItem>
                        <MenuItem
                          onSelect={() =>
                            void run(
                              () =>
                                apiFetch(`/api/visions/${v.id}`, {
                                  method: "PATCH",
                                  body: { archived: true },
                                }),
                              "Vision archived",
                            )
                          }
                        >
                          Archive
                        </MenuItem>
                        <MenuSeparator />
                        <MenuItem destructive onSelect={() => setDeleting(v)}>
                          Delete
                        </MenuItem>
                      </MenuContent>
                    </Menu>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
      <VisionDialog
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        vision={editing === "new" ? null : editing}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete '${deleting?.title ?? ""}'?`}
        description="Its image is deleted too. This can't be undone."
        confirmLabel="Delete"
        onConfirm={() => {
          const v = deleting;
          setDeleting(null);
          if (v)
            void run(
              () => apiFetch(`/api/visions/${v.id}`, { method: "DELETE" }),
              "Vision deleted",
            );
        }}
      />
    </Card>
  );
}

function VisionDialog({
  open,
  onOpenChange,
  vision,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  vision: Vision | null;
}) {
  const client = useQueryClient();
  const key = useKeyOnOpen(open);
  const [form, patch, dirty, seed] = useFormOnOpen(open, () => ({
    title: vision?.title ?? "",
    icon: vision?.icon ?? "",
    targetDate: vision?.targetDate ?? "",
  }));
  const [file, setFile] = React.useState<File | null>(null);
  const [fields, setFields] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);

  /** Signs, then uploads straight to Storage; the server checks the file before it's attached. */
  async function upload(image: File): Promise<string> {
    const signed = await apiFetch<{ uploadUrl: string; path: string }>("/api/uploads/sign", {
      method: "POST",
      body: { kind: "VISION_IMAGE", contentType: image.type, sizeBytes: image.size },
    });
    const res = await fetch(signed.uploadUrl, {
      method: "PUT",
      headers: { "content-type": image.type },
      body: image,
    });
    if (!res.ok) throw new Error("upload");
    return signed.path;
  }

  async function submit() {
    setSaving(true);
    setFields({});
    try {
      const imagePath = file ? await upload(file) : undefined;
      const body = {
        ...form,
        targetDate: form.targetDate || null,
        ...(imagePath ? { imagePath } : {}),
      };
      if (vision)
        await patchChanged(`/api/visions/${vision.id}`, body, {
          ...seed,
          targetDate: seed.targetDate || null,
        });
      else
        await apiFetch("/api/visions", {
          method: "POST",
          body,
          idempotencyKey: key,
        });
      await refreshAfter(client, "visions");
      notify(vision ? "Saved" : "Vision added");
      setFile(null);
      onOpenChange(false);
    } catch (err) {
      setFields(
        err instanceof ApiError
          ? (err.fields ?? { _root: err.message })
          : { _root: "Couldn't upload the image. Try again, or save without it." },
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={vision ? "Edit vision" : "Add vision"}
      dirty={dirty || file !== null}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={saving} onClick={() => void submit()}>
            {vision ? "Save" : "Add vision"}
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {fields._root ? <Notice tone="danger">{fields._root}</Notice> : null}
        <div className="grid grid-cols-[1fr_5rem] gap-4">
          <Field label="Title" error={fields.title}>
            {(p) => (
              <Input
                {...p}
                value={form.title}
                maxLength={200}
                onChange={(e) => patch({ title: e.target.value })}
              />
            )}
          </Field>
          <Field label="Emoji" optional error={fields.icon}>
            {(p) => (
              <Input
                {...p}
                value={form.icon}
                maxLength={16}
                onChange={(e) => patch({ icon: e.target.value })}
              />
            )}
          </Field>
        </div>
        <Field label="Target date" optional error={fields.targetDate}>
          {(p) => (
            <Input
              {...p}
              type="date"
              value={form.targetDate}
              onChange={(e) => patch({ targetDate: e.target.value })}
            />
          )}
        </Field>
        <Field
          label="Picture"
          optional
          hint="JPEG, PNG or WebP, up to 5 MB."
          error={fields.imagePath}
        >
          {(p) => (
            <Input
              {...p}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          )}
        </Field>
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Dialog>
  );
}
