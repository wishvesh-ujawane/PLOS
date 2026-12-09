"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Select, Textarea } from "@/components/ui/input";
import { notify } from "@/components/ui/toast";
import { ApiError } from "@/lib/query";
import { MEMORY_KINDS } from "@/lib/validations/memory";
import { KIND_LABELS, isMemoryKind, useMemoryMutations, type Memory } from "./use-memory";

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
  const { create, update } = useMemoryMutations();
  const [content, setContent] = React.useState(memory?.content ?? "");
  const [kind, setKind] = React.useState<Memory["kind"]>(memory?.kind ?? "FACT");
  const [pillarId, setPillarId] = React.useState(memory?.pillarId ?? "");
  const [errors, setErrors] = React.useState<Record<string, string>>({});

  const dirty =
    content !== (memory?.content ?? "") ||
    kind !== (memory?.kind ?? "FACT") ||
    pillarId !== (memory?.pillarId ?? "");
  const saving = create.isPending || update.isPending;

  async function save() {
    if (!content.trim()) {
      setErrors({ content: "Write what PLOS should remember." });
      return;
    }
    const input = { content: content.trim(), kind, pillarId: pillarId || null };
    try {
      if (memory) await update.mutateAsync({ id: memory.id, input });
      else await create.mutateAsync(input);
      notify(memory ? "Memory saved" : "PLOS will remember this");
      onClose();
    } catch (err) {
      setErrors(
        err instanceof ApiError
          ? (err.fields ?? { _root: err.message })
          : { _root: "Couldn't save. Try again." },
      );
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => !next && onClose()}
      title={memory ? "Edit memory" : "Add a memory"}
      dirty={dirty}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={saving} onClick={() => void save()}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {errors._root ? <p className="text-small text-danger">{errors._root}</p> : null}
        <Field label="What should PLOS remember?" error={errors.content}>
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
          error={errors.kind}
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
        <Field label="Pillar" error={errors.pillarId}>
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
