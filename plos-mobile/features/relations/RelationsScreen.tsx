import { addDays, formatDay, todayIst } from "@/lib/dates";
import { openPromisesText } from "@/lib/relations";
import { keyDateCreateSchema, personCreateSchema } from "@/lib/validations/relations";
import { router } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { StatusChip } from "~/components/ui/Chip";
import { EmptyState } from "~/components/ui/EmptyState";
import { Field } from "~/components/ui/Field";
import { ChoiceField, DateField, SwitchField } from "~/components/ui/Fields";
import { ListRow } from "~/components/ui/ListRow";
import { SegmentedControl } from "~/components/ui/SegmentedControl";
import { Sheet } from "~/components/ui/Sheet";
import { useToast } from "~/components/ui/Toast";
import { useSaving } from "~/features/shared/use-save-edit";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { closeIfAllowed } from "~/features/tasks/TaskSheets";
import { ApiError } from "~/lib/api/client";
import { useSyncStatus } from "~/lib/sync/provider";
import { space } from "~/lib/theme";
import { usePeople, useRelationsChanges, useUpcomingKeyDates } from "./hooks";

const NEEDS_CONNECTION = "Needs a connection";

export function firstErrors(
  issues: readonly { path: PropertyKey[]; message: string }[],
): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of issues) fields[String(issue.path[0])] ??= issue.message;
  return fields;
}

/** Relations (PRD FR-REL-*, DESIGN §14.x): people to keep in touch with, and key dates. */
export function RelationsScreen() {
  const today = todayIst();
  const [archived, setArchived] = useState(false);
  const [days, setDays] = useState<"14" | "30">("14");
  const { query, people } = usePeople(archived);
  const upcoming = useUpcomingKeyDates(days === "14" ? 14 : 30);
  const { online } = useSyncStatus();
  const [adding, setAdding] = useState<"person" | "date" | null>(null);

  return (
    <>
      <View style={styles.row}>
        <Button
          label="Add a person"
          disabled={!online}
          accessibilityHint={online ? undefined : NEEDS_CONNECTION}
          onPress={() => setAdding("person")}
        />
        <Button
          label="Add a key date"
          variant="secondary"
          disabled={!online}
          accessibilityHint={online ? undefined : NEEDS_CONNECTION}
          onPress={() => setAdding("date")}
        />
      </View>
      <Card>
        <AppText variant="heading" strong accessibilityRole="header">
          Coming up
        </AppText>
        <SegmentedControl
          label="Show"
          value={days}
          options={[
            { value: "14", label: "14 days" },
            { value: "30", label: "30 days" },
          ]}
          onChange={setDays}
        />
        <QueryRegion
          query={upcoming}
          what="key dates"
          isEmpty={(l) => l.length === 0}
          empty={<AppText tone="inkMuted">No key dates coming up.</AppText>}
        >
          {(list) =>
            list.map((k, index) => (
              <ListRow
                key={k.keyDate.id}
                first={index === 0}
                title={k.keyDate.title}
                secondary={formatDay(k.nextOccurrence, { weekday: true, today })}
                trailing={
                  <StatusChip
                    label={
                      k.daysAway === 0
                        ? "Today"
                        : k.daysAway === 1
                          ? "Tomorrow"
                          : `In ${k.daysAway} days`
                    }
                    tone={k.daysAway <= 7 ? "attention" : "neutral"}
                  />
                }
                onPress={
                  k.keyDate.personId
                    ? () => router.push(`/relations/${k.keyDate.personId}`)
                    : undefined
                }
              />
            ))
          }
        </QueryRegion>
      </Card>
      <SwitchField label="Show archived people" value={archived} onChange={setArchived} />
      <Card>
        <QueryRegion
          query={{ ...query, data: query.data ? people : undefined }}
          what="people"
          isEmpty={(l) => l.length === 0}
          empty={
            <EmptyState
              title={archived ? "No one archived." : "No one here yet."}
              explanation="Add the people you want to keep in touch with."
            />
          }
        >
          {(list) =>
            list.map((p, index) => (
              <ListRow
                key={p.id}
                first={index === 0}
                title={p.name}
                secondary={[
                  p.relationship,
                  p.lastContactOn
                    ? `Last contact ${formatDay(p.lastContactOn, { today })}`
                    : "No contact logged",
                  p.openPromises ? openPromisesText(p.openPromises) : null,
                  p.waiting ? "Waiting to sync" : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                trailing={
                  p.dueToReachOut ? <StatusChip label="Reach out" tone="attention" /> : null
                }
                onPress={() => router.push(`/relations/${p.id}`)}
              />
            ))
          }
        </QueryRegion>
      </Card>
      <AddPersonSheet open={adding === "person"} onClose={() => setAdding(null)} />
      <AddKeyDateSheet open={adding === "date"} personId={null} onClose={() => setAdding(null)} />
    </>
  );
}

function AddPersonSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const changes = useRelationsChanges();
  const toast = useToast();
  const saving = useSaving(open ? "new" : null);
  const blank = { name: "", relationship: "", city: "", every: "" };
  const [form, setForm] = useState(blank);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setForm(blank);
      setFields({});
    }
  }
  const patch = (p: Partial<typeof blank>) => setForm((f) => ({ ...f, ...p }));
  function save() {
    const every = form.every.trim();
    if (every && !/^\d+$/.test(every)) return setFields({ contactEveryDays: "Use whole days." });
    const parsed = personCreateSchema.safeParse({
      name: form.name,
      relationship: form.relationship,
      city: form.city,
      contactEveryDays: every ? Number(every) : null,
    });
    if (!parsed.success) return setFields(firstErrors(parsed.error.issues));
    setFields({});
    saving.run(() => changes.addPerson.mutateAsync(parsed.data), {
      saved: () => {
        toast("Person added");
        onClose();
      },
      failed: (err) =>
        setFields({ name: err instanceof ApiError ? err.message : "Couldn't save. Try again." }),
    });
  }
  return (
    <Sheet
      open={open}
      title="Add a person"
      onClose={() => void closeIfAllowed(JSON.stringify(form) !== JSON.stringify(blank), onClose)}
      busy={saving.pending}
      footer={<Button label="Add person" fill loading={saving.pending} onPress={save} />}
    >
      <Field
        label="Name"
        value={form.name}
        maxLength={200}
        error={fields.name}
        onChangeText={(name) => patch({ name })}
      />
      <Field
        label="Relationship (optional)"
        value={form.relationship}
        maxLength={200}
        onChangeText={(relationship) => patch({ relationship })}
      />
      <Field
        label="City (optional)"
        value={form.city}
        maxLength={200}
        onChangeText={(city) => patch({ city })}
      />
      <Field
        label="Keep in touch every (days, optional)"
        value={form.every}
        keyboardType="number-pad"
        maxLength={3}
        error={fields.contactEveryDays}
        onChangeText={(e) => patch({ every: e })}
      />
    </Sheet>
  );
}

export function AddKeyDateSheet({
  open,
  personId,
  onClose,
}: {
  open: boolean;
  personId: string | null;
  onClose: () => void;
}) {
  const today = todayIst();
  const changes = useRelationsChanges();
  const people = usePeople(false);
  const toast = useToast();
  const saving = useSaving(open ? "new" : null);
  const blank = { title: "", date: "", yearly: true, person: personId ?? "" };
  const [form, setForm] = useState(blank);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setForm(blank);
      setFields({});
    }
  }
  const patch = (p: Partial<typeof blank>) => setForm((f) => ({ ...f, ...p }));
  function save() {
    const parsed = keyDateCreateSchema.safeParse({
      title: form.title,
      date: form.date,
      repeatsYearly: form.yearly,
      personId: form.person || null,
    });
    if (!parsed.success) return setFields(firstErrors(parsed.error.issues));
    setFields({});
    saving.run(() => changes.addKeyDate.mutateAsync(parsed.data), {
      saved: () => {
        toast("Key date added");
        onClose();
      },
      failed: (err) =>
        setFields({ title: err instanceof ApiError ? err.message : "Couldn't save. Try again." }),
    });
  }
  return (
    <Sheet
      open={open}
      title="Add a key date"
      onClose={() => void closeIfAllowed(JSON.stringify(form) !== JSON.stringify(blank), onClose)}
      busy={saving.pending}
      footer={<Button label="Add key date" fill loading={saving.pending} onPress={save} />}
    >
      <Field
        label="Title"
        hint="For example: Asha's birthday"
        value={form.title}
        maxLength={200}
        error={fields.title}
        onChangeText={(title) => patch({ title })}
      />
      <DateField
        label="Date"
        value={form.date}
        error={fields.date}
        shortcuts={[
          { label: "Today", value: today },
          { label: "In a week", value: addDays(today, 7) },
        ]}
        onChange={(date) => patch({ date })}
      />
      <SwitchField
        label="Every year"
        value={form.yearly}
        onChange={(yearly) => patch({ yearly })}
      />
      {personId ? null : (
        <ChoiceField
          label="Person (optional)"
          value={form.person}
          choices={[
            { value: "", label: "No one" },
            ...people.people.map((p) => ({ value: p.id, label: p.name })),
          ]}
          onChange={(person) => patch({ person })}
        />
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
});
