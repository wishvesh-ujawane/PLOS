"use client";

import * as React from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ClashNotices, wordsFor } from "@/components/ui/clash-notice";
import { DiscardDialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { useBusyFocus, useDialogSave } from "@/components/ui/use-dialog-save";
import { useEditForm } from "@/components/ui/use-synced-form";
import { useUnsavedGuard } from "@/components/ui/use-unsaved-guard";
import { apiFetch } from "@/lib/query";
import type { AttachmentDetail } from "./upload";

const FROM_MACHINE = "Read by a machine, may contain mistakes";

interface Props {
  detail: AttachmentDetail;
  refresh: () => Promise<unknown>;
  onDirtyChange: (id: string, dirty: boolean) => void;
}

/** The text of a file, and correcting it in place (FR-ATT-07). */
export function TextCorrection(props: Props) {
  const [editing, setEditing] = React.useState(false);
  const correctRef = React.useRef<HTMLButtonElement>(null);
  const wasEditing = React.useRef(false);
  React.useLayoutEffect(() => {
    if (wasEditing.current && !editing) correctRef.current?.focus();
    wasEditing.current = editing;
  }, [editing]);
  const { detail } = props;

  if (editing) return <Editor {...props} onDone={() => setEditing(false)} />;
  return (
    <div className="space-y-2">
      <p>{detail.textSource ? FROM_MACHINE : "Corrected by you"}</p>
      <div
        role="group"
        aria-label={`Text in ${detail.name}`}
        tabIndex={0}
        className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-md bg-surface-sunken p-3 text-body text-ink wrap-anywhere focus-visible:outline-2 focus-visible:outline-accent"
      >
        {detail.text}
      </div>
      <Button
        ref={correctRef}
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => setEditing(true)}
      >
        <Pencil aria-hidden="true" />
        Correct the text
        <span className="sr-only"> in {detail.name}</span>
      </Button>
    </div>
  );
}

const toForm = (detail: AttachmentDetail | null) => ({ text: detail?.text ?? "" });

function Editor({ detail, refresh, onDirtyChange, onDone }: Props & { onDone: () => void }) {
  const edit = useEditForm(true, detail, toForm);
  const { fields, saving, save } = useDialogSave({ open: true, onClose: onDone, refresh });
  const [discarding, setDiscarding] = React.useState(false);
  const formRef = React.useRef<HTMLFormElement>(null);
  const textRef = React.useRef<HTMLTextAreaElement>(null);
  useBusyFocus(saving, formRef);
  React.useEffect(() => textRef.current?.focus(), []);

  const unsaved = edit.dirty || saving;
  useUnsavedGuard(unsaved);
  React.useEffect(() => {
    onDirtyChange(detail.id, unsaved);
    return () => onDirtyChange(detail.id, false);
  }, [detail.id, unsaved, onDirtyChange]);

  function submit() {
    const url = `/api/attachments/${detail.id}`;
    void save(
      (limit) =>
        edit.save({
          url,
          toBody: (form) => form,
          load: () => apiFetch<AttachmentDetail>(url),
          limit,
        }),
      { name: detail.name, message: "Saved" },
    );
  }

  return (
    <form
      ref={formRef}
      tabIndex={-1}
      noValidate
      aria-label={`Correct the text in ${detail.name}`}
      className="outline-none"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <fieldset role="none" disabled={saving} className="min-w-0 space-y-2">
        {fields._root ? <Notice tone="danger">{fields._root}</Notice> : null}
        <ClashNotices edit={edit} describe={wordsFor<{ text: string }>({ text: "Text" })} />
        <Field label="Text in this file" hint={FROM_MACHINE} error={fields.text}>
          {(control) => (
            <Textarea
              {...control}
              ref={textRef}
              maxRows={14}
              value={edit.form.text}
              onChange={(e) => edit.patch({ text: e.target.value })}
            />
          )}
        </Field>
        <div className="flex flex-col-reverse gap-2 tablet:flex-row tablet:justify-end">
          <Button
            type="button"
            variant="secondary"
            onClick={() => (edit.dirty ? setDiscarding(true) : onDone())}
          >
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            Save
          </Button>
        </div>
      </fieldset>
      <p aria-live="polite" className="sr-only">
        {saving ? "Saving…" : ""}
      </p>
      <DiscardDialog open={discarding} onOpenChange={setDiscarding} onDiscard={onDone} />
    </form>
  );
}
