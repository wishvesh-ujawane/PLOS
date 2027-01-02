import { formatDay, todayIst } from "@/lib/dates";
import { contactCreateSchema, personUpdateSchema } from "@/lib/validations/relations";
import { router } from "expo-router";
import { Trash2 } from "lucide-react-native";
import { useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { StatusChip } from "~/components/ui/Chip";
import { Field } from "~/components/ui/Field";
import { DateField } from "~/components/ui/Fields";
import { IconButton } from "~/components/ui/IconButton";
import { ListRow } from "~/components/ui/ListRow";
import { Notice } from "~/components/ui/Notice";
import { Sheet } from "~/components/ui/Sheet";
import { useToast } from "~/components/ui/Toast";
import { ChooseFirst, EditClashes } from "~/features/shared/ChangedElsewhere";
import { pick } from "~/features/shared/edits";
import { useEdits } from "~/features/shared/use-edits";
import { useSaving } from "~/features/shared/use-save-edit";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { completeTask } from "~/features/tasks/offline";
import { closeIfAllowed } from "~/features/tasks/TaskSheets";
import { ApiError } from "~/lib/api/client";
import { useSyncActions, useSyncStatus, useWaitingChanges } from "~/lib/sync/provider";
import { space } from "~/lib/theme";
import { usePerson, useRelationsChanges } from "./hooks";
import { PromiseChoices, PromisesCard } from "./Promises";
import { AddKeyDateSheet, firstErrors } from "./RelationsScreen";
import { editPerson, logContact, type PersonDetail } from "./schemas";
import { withWaitingPromises } from "./waiting";

const NEEDS_CONNECTION = "Needs a connection";
const SAVE_FAILED = "Couldn't save that on this phone. Try again.";

/** A person (`/relations/[id]`): details, contact history and key dates. Edits and logging contact work offline. */
export function PersonScreen({ id }: { id: string }) {
  const today = todayIst();
  const { query, person } = usePerson(id);
  const { queueChange } = useSyncActions();
  const { online } = useSyncStatus();
  const changes = useRelationsChanges();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [logging, setLogging] = useState(false);
  const [addingDate, setAddingDate] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (change: () => Promise<unknown>, done: string) => {
    setError(null);
    try {
      await change();
      toast(done);
    } catch {
      setError(SAVE_FAILED);
    }
  };

  return (
    <QueryRegion
      query={{ ...query, data: person ?? undefined }}
      what="this person"
      isEmpty={() => false}
      empty={null}
    >
      {(p) => (
        <>
          <View style={styles.header}>
            <AppText variant="title" strong accessibilityRole="header">
              {p.name}
            </AppText>
            <View style={styles.row}>
              {p.relationship ? <StatusChip label={p.relationship} /> : null}
              {p.city ? <StatusChip label={p.city} /> : null}
              {p.dueToReachOut ? <StatusChip label="Reach out" tone="attention" /> : null}
              {p.archivedAt ? <StatusChip label="Archived" /> : null}
              {p.waiting ? <StatusChip label="Waiting to sync" /> : null}
            </View>
            <AppText tone="inkMuted">
              {[
                p.lastContactOn
                  ? `Last contact ${formatDay(p.lastContactOn, { today })}`
                  : "No contact logged",
                p.contactEveryDays ? `keep in touch every ${p.contactEveryDays} days` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </AppText>
            {p.notes ? <AppText>{p.notes}</AppText> : null}
            <View style={styles.row}>
              <Button label="Log contact" onPress={() => setLogging(true)} />
              <Button label="Edit" variant="secondary" onPress={() => setEditing(true)} />
              <Button
                label={p.archivedAt ? "Restore" : "Archive"}
                variant="ghost"
                onPress={() =>
                  void run(
                    () =>
                      queueChange(editPerson, {
                        id: p.id,
                        name: p.name,
                        patch: { archived: !p.archivedAt },
                      }),
                    p.archivedAt ? "Restored" : "Archived",
                  )
                }
              />
              <Button
                label="Delete"
                variant="destructive-ghost"
                disabled={!online}
                accessibilityHint={online ? undefined : NEEDS_CONNECTION}
                onPress={() =>
                  Alert.alert(
                    `Delete '${p.name}'?`,
                    "Their contact history is deleted; key dates and tasks stay. This can't be undone.",
                    [
                      { text: "Cancel", style: "cancel" },
                      {
                        text: "Delete",
                        style: "destructive",
                        onPress: () =>
                          changes.removePerson.mutate(p.id, {
                            onSuccess: () => {
                              toast("Person deleted");
                              router.back();
                            },
                            onError: (err) =>
                              setError(
                                err instanceof ApiError
                                  ? err.message
                                  : "Couldn't delete. Try again.",
                              ),
                          }),
                      },
                    ],
                  )
                }
              />
            </View>
          </View>
          {error ? <Notice tone="danger">{error}</Notice> : null}
          {p.promises ? <PromisesCard key={p.id} person={p} promises={p.promises} /> : null}
          <Card>
            <AppText variant="heading" strong accessibilityRole="header">
              Key dates
            </AppText>
            {p.keyDates.length === 0 ? <AppText tone="inkMuted">No key dates.</AppText> : null}
            {p.keyDates.map((k, index) => (
              <ListRow
                key={k.id}
                first={index === 0}
                title={k.title}
                secondary={`${formatDay(k.date)}${k.repeatsYearly ? " · every year" : ""}${k.nextOccurrence ? ` · next ${formatDay(k.nextOccurrence, { today })}` : ""}`}
                trailing={
                  <IconButton
                    icon={Trash2}
                    label={`Delete '${k.title}'`}
                    disabled={!online}
                    onPress={() =>
                      changes.removeKeyDate.mutate(k.id, {
                        onError: (err) =>
                          setError(
                            err instanceof ApiError ? err.message : "Couldn't delete. Try again.",
                          ),
                      })
                    }
                  />
                }
              />
            ))}
            <Button
              label="Add a key date"
              variant="secondary"
              disabled={!online}
              accessibilityHint={online ? undefined : NEEDS_CONNECTION}
              onPress={() => setAddingDate(true)}
            />
          </Card>
          <Card>
            <AppText variant="heading" strong accessibilityRole="header">
              Contact history
            </AppText>
            {p.contacts.length === 0 ? (
              <AppText tone="inkMuted">No contact logged yet.</AppText>
            ) : null}
            {p.contacts.map((c, index) => (
              <ListRow
                key={c.id}
                first={index === 0}
                title={formatDay(c.contactedOn, { weekday: true, today })}
                secondary={c.note ?? undefined}
              />
            ))}
          </Card>
          <PersonSheet open={editing} person={p} onClose={() => setEditing(false)} />
          <LogContactSheet
            open={logging}
            person={p}
            onClose={() => setLogging(false)}
            onNotTicked={setError}
          />
          <AddKeyDateSheet open={addingDate} personId={p.id} onClose={() => setAddingDate(false)} />
        </>
      )}
    </QueryRegion>
  );
}

/** Edits a person. Only the changed fields are sent, so a newer edit to another one stays. */
function PersonSheet({
  open,
  person,
  onClose,
}: {
  open: boolean;
  person: PersonDetail;
  onClose: () => void;
}) {
  const { queueChange } = useSyncActions();
  const toast = useToast();
  const edits = useEdits(
    {
      name: person.name,
      relationship: person.relationship ?? "",
      city: person.city ?? "",
      notes: person.notes ?? "",
      every: person.contactEveryDays ? String(person.contactEveryDays) : "",
    },
    open ? person.id : null,
  );
  const { form, changed, patch, reopened } = edits;
  const saving = useSaving(open ? person.id : null);
  const [fields, setFields] = useState<Record<string, string>>({});
  if (reopened) setFields({});
  function save() {
    const every = form.every.trim();
    if (every && !/^\d+$/.test(every)) return setFields({ contactEveryDays: "Use whole days." });
    const parsed = personUpdateSchema.safeParse({
      name: form.name,
      relationship: form.relationship,
      city: form.city,
      notes: form.notes,
      contactEveryDays: every ? Number(every) : null,
    });
    if (!parsed.success) return setFields(firstErrors(parsed.error.issues));
    saving.run(
      () =>
        queueChange(editPerson, {
          id: person.id,
          name: form.name.trim(),
          patch: pick(
            parsed.data,
            changed.map((key) => (key === "every" ? "contactEveryDays" : key)),
          ),
          from: person,
        }),
      {
        saved: () => {
          toast("Saved");
          onClose();
        },
        failed: () => setFields({ name: SAVE_FAILED }),
      },
    );
  }
  return (
    <Sheet
      open={open}
      title="Edit person"
      onClose={() => void closeIfAllowed(changed.length > 0, onClose)}
      busy={saving.pending}
      footer={
        <>
          <ChooseFirst edits={edits} />
          <Button
            label="Save changes"
            fill
            disabled={changed.length === 0 || edits.changedElsewhere.length > 0}
            loading={saving.pending}
            onPress={save}
          />
        </>
      }
    >
      <EditClashes
        edits={edits}
        about={form.name}
        words={{
          name: "name",
          relationship: "relationship",
          city: "city",
          notes: "notes",
          every: ["contact reminder", (days) => days && `every ${days} days`],
        }}
      />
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
      <Field
        label="Notes (optional)"
        value={form.notes}
        multiline
        maxLength={10_000}
        onChangeText={(notes) => patch({ notes })}
      />
    </Sheet>
  );
}

/** Logs being in touch, and offers the promises to tick at the same time (FR-REL-04, FR-REL-06). */
function LogContactSheet({
  open,
  person,
  onClose,
  onNotTicked,
}: {
  open: boolean;
  person: PersonDetail;
  onClose: () => void;
  /** The contact is logged but a tick wasn't saved: said on the person's screen. */
  onNotTicked: (message: string) => void;
}) {
  const today = todayIst();
  const { queueChange } = useSyncActions();
  const waiting = useWaitingChanges();
  const toast = useToast();
  const saving = useSaving(open ? person.id : null);
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [fields, setFields] = useState<Record<string, string>>({});
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setDate(today);
      setNote("");
      setChosen(new Set());
      setFields({});
    }
  }
  const promised = person.promises
    ? withWaitingPromises(person.promises, person.id, waiting, today).open
    : [];
  function save() {
    const parsed = contactCreateSchema.safeParse({ contactedOn: date, note });
    if (!parsed.success) return setFields(firstErrors(parsed.error.issues));
    if (parsed.data.contactedOn > today)
      return setFields({ contactedOn: "Pick today or an earlier day." });
    const { contactedOn, note: text } = parsed.data;
    const ticks = promised.filter((p) => chosen.has(p.id));
    saving.run(
      async () => {
        await queueChange(logContact, {
          personId: person.id,
          name: person.name,
          contactedOn,
          note: text ?? null,
        });
        const failed: string[] = [];
        for (const { id, title } of ticks) {
          try {
            await queueChange(completeTask, { id, title });
          } catch {
            failed.push(title);
          }
        }
        return failed;
      },
      {
        saved: (failed) => {
          if (failed.length > 0) {
            const what = failed.length === 1 ? `'${failed[0]}'` : `${failed.length} promises`;
            onNotTicked(
              `The contact is logged, but ${what} couldn't be ticked off. Tick it under Promised.`,
            );
          } else toast("Contact logged");
          onClose();
        },
        failed: () => setFields({ note: SAVE_FAILED }),
      },
    );
  }
  return (
    <Sheet
      open={open}
      title={`Log contact with ${person.name}`}
      onClose={() => void closeIfAllowed(note.trim() !== "" || chosen.size > 0, onClose)}
      busy={saving.pending}
      footer={<Button label="Log contact" fill loading={saving.pending} onPress={save} />}
    >
      <DateField
        label="When"
        value={date}
        error={fields.contactedOn}
        shortcuts={[{ label: "Today", value: today }]}
        onChange={setDate}
      />
      <Field
        label="Note (optional)"
        value={note}
        maxLength={500}
        multiline
        error={fields.note}
        onChangeText={setNote}
      />
      <PromiseChoices
        open={promised}
        chosen={chosen}
        onChange={setChosen}
        disabled={saving.pending}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  header: { gap: space[3] },
  row: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
});
