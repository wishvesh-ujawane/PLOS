import { useState } from "react";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Field } from "~/components/ui/Field";
import { ChoiceField } from "~/components/ui/Fields";
import { Notice } from "~/components/ui/Notice";
import { Sheet } from "~/components/ui/Sheet";
import { useToast } from "~/components/ui/Toast";
import { pick } from "~/features/shared/edits";
import { useEdits } from "~/features/shared/use-edits";
import { useSaving } from "~/features/shared/use-save-edit";
import { closeIfAllowed } from "~/features/tasks/TaskSheets";
import { ApiError } from "~/lib/api/client";
import { useSyncStatus } from "~/lib/sync/provider";
import { useMemoryChanges } from "./hooks";
import { KIND_LABELS, type Memory } from "./schemas";

const NONE = "NONE";

/** Add a memory by hand, or edit one (content, kind, pillar). Mounted only while open. */
export function MemorySheet({
  memory,
  pillars,
  onClose,
}: {
  /** null adds a new memory. */
  memory: Memory | null;
  pillars: readonly { id: string; name: string }[];
  onClose: () => void;
}) {
  const { online } = useSyncStatus();
  const { create, update } = useMemoryChanges();
  const toast = useToast();
  const { form, changed, patch } = useEdits(
    {
      content: memory?.content ?? "",
      kind: memory?.kind ?? ("FACT" as Memory["kind"]),
      pillarId: memory?.pillarId ?? NONE,
    },
    memory?.id ?? "new",
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const saving = useSaving(memory?.id ?? "new");

  function save() {
    if (!form.content.trim()) return setErrors({ content: "Write what PLOS should remember." });
    setErrors({});
    const input = {
      content: form.content.trim(),
      kind: form.kind,
      pillarId: form.pillarId === NONE ? null : form.pillarId,
    };
    saving.run(
      () =>
        memory
          ? update.mutateAsync({ id: memory.id, input: pick(input, changed) })
          : create.mutateAsync(input),
      {
        saved: () => {
          toast(memory ? "Memory saved" : "PLOS will remember this");
          onClose();
        },
        failed: (err) =>
          setErrors(
            err instanceof ApiError
              ? (err.fields ?? { _root: err.message })
              : { _root: "Couldn't save. Try again." },
          ),
      },
    );
  }

  return (
    <Sheet
      open
      title={memory ? "Edit memory" : "Add a memory"}
      onClose={() => void closeIfAllowed(changed.length > 0, onClose)}
      busy={saving.pending}
      footer={
        <Button
          label="Save"
          fill
          disabled={!online || (memory !== null && changed.length === 0)}
          accessibilityHint={online ? undefined : "Needs a connection"}
          loading={saving.pending}
          onPress={save}
        />
      }
    >
      {errors._root ? <Notice tone="danger">{errors._root}</Notice> : null}
      <Field
        label="What should PLOS remember?"
        value={form.content}
        multiline
        maxLength={500}
        error={errors.content}
        onChangeText={(content) => patch({ content })}
      />
      <ChoiceField
        label="Kind"
        value={form.kind}
        choices={(Object.keys(KIND_LABELS) as Memory["kind"][]).map((k) => ({
          value: k,
          label: KIND_LABELS[k],
        }))}
        error={errors.kind}
        onChange={(kind) => patch({ kind })}
      />
      <AppText variant="small" tone="inkMuted">
        Context is forgotten after 90 days unless pinned.
      </AppText>
      <ChoiceField
        label="Pillar"
        value={form.pillarId}
        choices={[
          { value: NONE, label: "None" },
          ...pillars.map((p) => ({ value: p.id, label: p.name })),
        ]}
        error={errors.pillarId}
        onChange={(pillarId) => patch({ pillarId })}
      />
    </Sheet>
  );
}
