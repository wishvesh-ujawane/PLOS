"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Select, Textarea } from "@/components/ui/input";
import { useDialogSave } from "@/components/ui/use-dialog-save";
import { apiFetch } from "@/lib/query";
import { MEMORY_KINDS } from "@/lib/validations/memory";
import { KIND_LABELS, isMemoryKind, useRefreshMemories, type Memory } from "./use-memory";

/** Add a memory by hand, or edit one (content, kind, pillar). */
/** Mounted only while open, so its fields start from `memory` each time. */
export function MemoryEditDialog({
  memory,
  onClose,
  pillars,
}: {
  /** null adds a new memory. */
  memory: Memory | null;
  onClose: () => void;
  pillars: Array<{ id: string; name: string }>;
}) {
  const refresh = useRefreshMemories();
  const [content, setContent] = React.useState(memory?.content ?? "");
  const [kind, setKind] = React.useState<Memory["kind"]>(memory?.kind ?? "FACT");
  const [pillarId, setPillarId] = React.useState(memory?.pillarId ?? "");
  // A late answer only ever closes the dialog that sent it.
  const { fields, saving, save, invalid } = useDialogSave({ open: true, onClose, refresh });

  const dirty =
    content !== (memory?.content ?? "") ||
    kind !== (memory?.kind ?? "FACT") ||
    pillarId !== (memory?.pillarId ?? "");

  function submit() {
    if (!content.trim()) return invalid({ content: "Write what PLOS should remember." });
    const input = { content: content.trim(), kind, pillarId: pillarId || null };
    void save(
      (limit, keyFor) =>
        apiFetch<Memory>(memory ? `/api/memories/${memory.id}` : "/api/memories", {
          method: memory ? "PATCH" : "POST",
          body: input,
          ...(memory ? {} : { idempotencyKey: keyFor(input) }),
          signal: limit,
        }),
      {
        name: input.content.slice(0, 60),
        message: memory ? "Memory saved" : "PLOS will remember this",
      },
    );
  }

  return (
    <Dialog
      open
      busy={saving}
      onOpenChange={(next) => !next && onClose()}
      title={memory ? "Edit memory" : "Add a memory"}
      dirty={dirty}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={saving} onClick={submit}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {fields._root ? <p className="text-small text-danger">{fields._root}</p> : null}
        <Field label="What should PLOS remember?" error={fields.content}>
          {(p) => (
            <Textarea
              {...p}
              rows={3}
              maxLength={500}
              value={content}
              onChange={(e) => setContent(e.target.value)}
            />
          )}
        </Field>
        <Field
          label="Kind"
          hint="Context is forgotten after 90 days unless pinned."
          error={fields.kind}
        >
          {(p) => (
            <Select
              {...p}
              value={kind}
              onChange={(e) => isMemoryKind(e.target.value) && setKind(e.target.value)}
            >
              {MEMORY_KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABELS[k]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Pillar" error={fields.pillarId}>
          {(p) => (
            <Select {...p} value={pillarId} onChange={(e) => setPillarId(e.target.value)}>
              <option value="">None</option>
              {pillars.map((pl) => (
                <option key={pl.id} value={pl.id}>
                  {pl.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
    </Dialog>
  );
}
