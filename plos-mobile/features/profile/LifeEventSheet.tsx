import { LIFE_EVENT_KINDS } from "@/lib/validations/profile";
import { todayIst } from "@/lib/dates";
import { useState } from "react";
import { Button } from "~/components/ui/Button";
import { Field } from "~/components/ui/Field";
import { ChoiceField, DateField } from "~/components/ui/Fields";
import { Notice } from "~/components/ui/Notice";
import { Sheet } from "~/components/ui/Sheet";
import { useToast } from "~/components/ui/Toast";
import { useOnline } from "~/features/settings/hooks";
import { ChooseFirst, EditClashes, sayDay } from "~/features/shared/ChangedElsewhere";
import { pick } from "~/features/shared/edits";
import { useEdits } from "~/features/shared/use-edits";
import { useSaving } from "~/features/shared/use-save-edit";
import { closeIfAllowed } from "~/features/tasks/TaskSheets";
import { ApiError } from "~/lib/api/client";
import { useProfileChanges } from "./hooks";
import { LIFE_EVENT_LABELS, type LifeEvent } from "./schemas";

const NONE = "NONE";

/** Add or edit a life event (FR-PRF-06). Mounted only while open. */
export function LifeEventSheet({
  event,
  pillars,
  onClose,
}: {
  /** null adds a new one. */
  event: LifeEvent | null;
  pillars: readonly { id: string; name: string }[];
  onClose: () => void;
}) {
  const { online, hint } = useOnline();
  const { saveEvent } = useProfileChanges();
  const toast = useToast();
  const today = todayIst();
  const edits = useEdits(
    {
      title: event?.title ?? "",
      date: event?.date ?? today,
      kind: event?.kind ?? ("FAMILY" as LifeEvent["kind"]),
      pillarId: event?.pillarId ?? NONE,
      notes: event?.notes ?? "",
    },
    event?.id ?? "new",
  );
  const { form, changed, patch } = edits;
  const saving = useSaving(event?.id ?? "new");
  const [fields, setFields] = useState<Record<string, string>>({});

  function save() {
    if (!form.title.trim()) return setFields({ title: "Say what happened." });
    setFields({});
    const input = {
      title: form.title.trim(),
      date: form.date,
      kind: form.kind,
      pillarId: form.pillarId === NONE ? null : form.pillarId,
      notes: form.notes.trim() || null,
    };
    saving.run(
      // Only what was changed, so a newer edit to another field stays.
      () => saveEvent.mutateAsync({ from: event, input: event ? pick(input, changed) : input }),
      {
        saved: (outcome) => {
          // The form stays open and asks which version to keep.
          if (outcome === "clash") return;
          toast(event ? "Life event saved" : "Life event added");
          onClose();
        },
        failed: (e) =>
          setFields(
            e instanceof ApiError
              ? (e.fields ?? { _root: e.message })
              : { _root: "Couldn't save. Try again." },
          ),
      },
    );
  }

  return (
    <Sheet
      open
      title={event ? "Edit life event" : "Add life event"}
      onClose={() => void closeIfAllowed(changed.length > 0, onClose)}
      busy={saving.pending}
      footer={
        <>
          <ChooseFirst edits={edits} />
          <Button
            label="Save"
            fill
            disabled={
              !online ||
              (event !== null && (changed.length === 0 || edits.changedElsewhere.length > 0))
            }
            accessibilityHint={hint}
            loading={saving.pending}
            onPress={save}
          />
        </>
      }
    >
      {fields._root ? <Notice tone="danger">{fields._root}</Notice> : null}
      <EditClashes
        edits={edits}
        about={form.title}
        words={{
          title: "title",
          date: ["date", sayDay],
          kind: ["kind", (kind) => LIFE_EVENT_LABELS[kind]],
          pillarId: ["pillar", (id) => pillars.find((p) => p.id === id)?.name ?? ""],
          notes: "notes",
        }}
      />
      <Field
        label="What happened"
        value={form.title}
        maxLength={200}
        error={fields.title}
        onChangeText={(title) => patch({ title })}
      />
      <DateField
        label="Date"
        value={form.date}
        error={fields.date}
        shortcuts={[{ label: "Today", value: today }]}
        onChange={(date) => patch({ date })}
      />
      <ChoiceField
        label="Kind"
        value={form.kind}
        choices={LIFE_EVENT_KINDS.map((k) => ({ value: k, label: LIFE_EVENT_LABELS[k] }))}
        error={fields.kind}
        onChange={(kind) => patch({ kind })}
      />
      <ChoiceField
        label="Pillar (optional)"
        value={form.pillarId}
        choices={[
          { value: NONE, label: "None" },
          ...pillars.map((p) => ({ value: p.id, label: p.name })),
        ]}
        error={fields.pillarId}
        onChange={(pillarId) => patch({ pillarId })}
      />
      <Field
        label="Notes (optional)"
        value={form.notes}
        multiline
        maxLength={2000}
        error={fields.notes}
        onChangeText={(notes) => patch({ notes })}
      />
    </Sheet>
  );
}
