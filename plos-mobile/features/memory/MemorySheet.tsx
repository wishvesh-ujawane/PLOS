import { useState } from "react";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Field } from "~/components/ui/Field";
import { ChoiceField } from "~/components/ui/Fields";
import { Notice } from "~/components/ui/Notice";
import { Sheet } from "~/components/ui/Sheet";
import { useToast } from "~/components/ui/Toast";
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
  const [content, setContent] = useState(memory?.content ?? "");
  const [kind, setKind] = useState<Memory["kind"]>(memory?.kind ?? "FACT");
  const [pillarId, setPillarId] = useState(memory?.pillarId ?? NONE);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const saving = create.isPending || update.isPending;

  function save() {
    if (!content.trim()) return setErrors({ content: "Write what PLOS should remember." });
    setErrors({});
    const input = { content: content.trim(), kind, pillarId: pillarId === NONE ? null : pillarId };
    const done = {
      onSuccess: () => {
        toast(memory ? "Memory saved" : "PLOS will remember this");
        onClose();
      },
      onError: (err: Error) =>
        setErrors(
          err instanceof ApiError
            ? (err.fields ?? { _root: err.message })
            : { _root: "Couldn't save. Try again." },
        ),
    };
    if (memory) update.mutate({ id: memory.id, input }, done);
    else create.mutate(input, done);
  }

  return (
    <Sheet open title={memory ? "Edit memory" : "Add a memory"} onClose={onClose}>
      {errors._root ? <Notice tone="danger">{errors._root}</Notice> : null}
      <Field
        label="What should PLOS remember?"
        value={content}
        multiline
        maxLength={500}
        error={errors.content}
        onChangeText={setContent}
      />
      <ChoiceField
        label="Kind"
        value={kind}
        choices={(Object.keys(KIND_LABELS) as Memory["kind"][]).map((k) => ({
          value: k,
          label: KIND_LABELS[k],
        }))}
        error={errors.kind}
        onChange={setKind}
      />
      <AppText variant="small" tone="inkMuted">
        Context is forgotten after 90 days unless pinned.
      </AppText>
      <ChoiceField
        label="Pillar"
        value={pillarId}
        choices={[
          { value: NONE, label: "None" },
          ...pillars.map((p) => ({ value: p.id, label: p.name })),
        ]}
        error={errors.pillarId}
        onChange={setPillarId}
      />
      <Button
        label="Save"
        disabled={!online}
        accessibilityHint={online ? undefined : "Needs a connection"}
        loading={saving}
        onPress={save}
      />
    </Sheet>
  );
}
