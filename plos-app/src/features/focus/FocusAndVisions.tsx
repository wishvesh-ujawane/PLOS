"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ClashNotices, sayDay, wordsFor } from "@/components/ui/clash-notice";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Notice } from "@/components/ui/notice";
import { ProgressBar } from "@/components/ui/progress";
import { notify } from "@/components/ui/toast";
import { useDialogSave } from "@/components/ui/use-dialog-save";
import { loadFromList, useEditForm } from "@/components/ui/use-synced-form";
import { useFormOnOpen } from "@/features/tasks/TaskForm";
import { formatDay, formatRelativeDay, todayIst } from "@/lib/dates";
import { FOCUS_DAYS, visionDateStage } from "@/lib/focus";
import { ApiError, apiFetch, queryKeys, refreshAfter } from "@/lib/query";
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
  updatedAt: string;
}

const FOCUS_KEY = queryKeys.focus();
const VISIONS_KEY = queryKeys.visions();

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
  const { fields, saving, save } = useDialogSave({
    open,
    onClose: () => onOpenChange(false),
    refresh: () => refreshAfter(client, "focus"),
  });

  function submit() {
    void save(
      (limit, keyFor) =>
        apiFetch("/api/focus", {
          method: "POST",
          body: form,
          idempotencyKey: keyFor(form),
          signal: limit,
        }),
      { name: form.text.trim(), message: "Focus set" },
    );
  }

  return (
    <Dialog
      busy={saving}
      open={open}
      onOpenChange={onOpenChange}
      title="Set a 90-day focus"
      dirty={form.text.trim() !== "" || form.why.trim() !== ""}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={saving} onClick={submit}>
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
          submit();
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

interface VisionForm {
  title: string;
  icon: string;
  targetDate: string;
  imagePath: string | null;
}

const visionForm = (vision: Vision | null): VisionForm => ({
  title: vision?.title ?? "",
  icon: vision?.icon ?? "",
  targetDate: vision?.targetDate ?? "",
  imagePath: vision?.imagePath ?? null,
});

const visionBody = ({ imagePath, ...form }: VisionForm) => ({
  ...form,
  targetDate: form.targetDate || null,
  ...(imagePath ? { imagePath } : {}),
});

const VISION_WORDS = wordsFor<VisionForm>({
  title: "Title",
  icon: "Emoji",
  targetDate: ["Target date", sayDay],
  imagePath: ["Picture", (path) => (path ? undefined : "")],
});

/** A picture of 5 MB on a slow connection. */
const UPLOAD_LIMIT_MS = 120_000;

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
  const edit = useEditForm(open, vision, visionForm);
  const { form, patch, dirty } = edit;
  const [file, setFile] = React.useState<File | null>(null);
  const { fields, saving, save } = useDialogSave({
    open,
    onClose: () => onOpenChange(false),
    refresh: () => refreshAfter(client, "visions"),
  });
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setFile(null);
  }

  /** Signs, then uploads straight to Storage; the server checks the file before it's attached. */
  async function upload(image: File, limit: AbortSignal): Promise<string> {
    const signed = await apiFetch<{ uploadUrl: string; path: string }>("/api/uploads/sign", {
      method: "POST",
      body: { kind: "VISION_IMAGE", contentType: image.type, sizeBytes: image.size },
      signal: limit,
    });
    const res = await fetch(signed.uploadUrl, {
      method: "PUT",
      headers: { "content-type": image.type },
      body: image,
      signal: limit,
    });
    if (!res.ok) throw new Error("upload");
    return signed.path;
  }

  function submit() {
    void save(
      async (limit, keyFor) => {
        // While a choice is still to be made nothing is saved, so the picture stays picked too.
        const waiting = edit.clashes.length > 0;
        const picture = file && !waiting ? { imagePath: await upload(file, limit) } : {};
        if (picture.imagePath) {
          // Once uploaded it is part of the form: saving again doesn't upload it twice.
          patch(picture);
          setFile((now) => (now === file ? null : now));
        }
        if (vision) {
          return edit.save(
            {
              url: `/api/visions/${vision.id}`,
              toBody: visionBody,
              load: () => loadFromList<Vision>("/api/visions", vision.id),
              limit,
            },
            picture,
          );
        }
        const body = visionBody({ ...form, ...picture });
        return apiFetch("/api/visions", {
          method: "POST",
          body,
          idempotencyKey: keyFor(body),
          signal: limit,
        });
      },
      {
        name: form.title.trim(),
        message: vision ? "Saved" : "Vision added",
        otherwise: "Couldn't upload the image. Try again, or save without it.",
        ...(file ? { limitMs: UPLOAD_LIMIT_MS } : {}),
      },
    );
  }

  return (
    <Dialog
      busy={saving}
      open={open}
      onOpenChange={onOpenChange}
      title={vision ? "Edit vision" : "Add vision"}
      dirty={dirty || file !== null}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={saving} onClick={submit}>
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
          submit();
        }}
      >
        {fields._root ? <Notice tone="danger">{fields._root}</Notice> : null}
        <ClashNotices edit={edit} describe={VISION_WORDS} />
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
              onChange={(e) => {
                // Another choice, or none, replaces a picture uploaded by a save that was held back.
                patch({ imagePath: edit.base.imagePath });
                setFile(e.target.files?.[0] ?? null);
              }}
            />
          )}
        </Field>
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Dialog>
  );
}
