import {
  BODY_LABELS,
  DECISION_FIELDS,
  showsLink,
  type NoteForm,
} from "@/features/library/note-form";
import { addDays, todayIst } from "@/lib/dates";
import { NOTE_KIND_LABELS, NOTE_KINDS, NOTE_TITLE_MAX } from "@/lib/notes";
import { DateField, ChoiceField, SwitchField } from "~/components/ui/Fields";
import { Field } from "~/components/ui/Field";
import { SegmentedControl } from "~/components/ui/SegmentedControl";
import { usePillarOptions } from "~/features/tasks/hooks";
import type { NoteFieldErrors } from "./form";

/** The fields of a Library item (DESIGN §14.9a), for adding, "To Library" and editing. */
export function NoteFields({
  form,
  errors,
  onChange,
}: {
  form: NoteForm;
  errors: NoteFieldErrors;
  onChange: (changes: Partial<NoteForm>) => void;
}) {
  const pillars = usePillarOptions();
  const today = todayIst();
  const decision = form.kind === "DECISION";
  return (
    <>
      <SegmentedControl
        label="Type"
        value={form.kind}
        options={NOTE_KINDS.map((kind) => ({ value: kind, label: NOTE_KIND_LABELS[kind] }))}
        onChange={(kind) => onChange({ kind })}
      />
      <Field
        label={decision ? "Decision" : "Title"}
        value={form.title}
        maxLength={NOTE_TITLE_MAX}
        error={errors.title}
        onChangeText={(title) => onChange({ title })}
      />
      {showsLink(form.kind, errors.url) ? (
        <Field
          label="Link (optional)"
          value={form.url}
          placeholder="https://"
          keyboardType="url"
          autoCapitalize="none"
          autoCorrect={false}
          error={errors.url}
          onChangeText={(url) => onChange({ url })}
        />
      ) : null}
      {/* No maxLength: it would cut a long text that is only being read. */}
      <Field
        label={`${BODY_LABELS[form.kind]} (optional)`}
        area
        value={form.body}
        error={errors.body}
        onChangeText={(body) => onChange({ body })}
      />
      {decision ? (
        <>
          {DECISION_FIELDS.map(([key, label]) => (
            <Field
              key={key}
              label={`${label} (optional)`}
              area
              value={form[key]}
              error={errors[key]}
              onChangeText={(value) => onChange({ [key]: value })}
            />
          ))}
          <DateField
            label="Review on (optional)"
            hint="The day to check whether it worked out. YYYY-MM-DD."
            value={form.reviewOn}
            error={errors.reviewOn}
            shortcuts={[
              { label: "In a month", value: addDays(today, 30) },
              { label: "In 3 months", value: addDays(today, 91) },
              { label: "In a year", value: addDays(today, 365) },
              { label: "No date", value: "" },
            ]}
            onChange={(reviewOn) => onChange({ reviewOn })}
          />
        </>
      ) : null}
      <ChoiceField
        label="Pillar (optional)"
        value={form.pillarId}
        error={errors.pillarId}
        choices={[
          { value: "", label: "No pillar" },
          ...(pillars.data ?? []).map((p) => ({ value: p.id, label: p.name })),
        ]}
        onChange={(pillarId) => onChange({ pillarId })}
      />
      <SwitchField
        label="Don't use with AI"
        description="PLOS will leave this out when it answers from your Library, except where an earlier chat reply already quoted it: that stays in the chat, and the AI can still see it there."
        value={!form.useWithAi}
        onChange={(off) => onChange({ useWithAi: !off })}
      />
    </>
  );
}
