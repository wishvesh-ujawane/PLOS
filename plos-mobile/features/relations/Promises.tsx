import { formatRelativeDay, addDays, todayIst } from "@/lib/dates";
import { promiseDay } from "@/lib/relations";
import { isOverdue } from "@/lib/tasks";
import { taskCreateSchema } from "@/lib/validations/task";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { Field } from "~/components/ui/Field";
import { DateField } from "~/components/ui/Fields";
import { Notice } from "~/components/ui/Notice";
import { RoundCheck } from "~/components/ui/RoundCheck";
import { Sheet } from "~/components/ui/Sheet";
import { useToast } from "~/components/ui/Toast";
import { useSaving } from "~/features/shared/use-save-edit";
import { completeTask, createTask, uncompleteTask } from "~/features/tasks/offline";
import { TaskRow } from "~/features/tasks/TaskRow";
import { closeIfAllowed } from "~/features/tasks/TaskSheets";
import { useSyncActions, useWaitingChanges } from "~/lib/sync/provider";
import { size, space } from "~/lib/theme";
import { firstErrors } from "./RelationsScreen";
import type { PersonDetail, Promises } from "./schemas";
import { promiseRow, withWaitingPromises, type ShownPromise } from "./waiting";

const SAVE_FAILED = "Couldn't save that on this phone. Try again.";
/** A ticked row stays where it was this long (DESIGN §8.4). */
const DONE_LINGER_MS = 2000;

/**
 * "Promised" on a person's page (FR-REL-06, DESIGN §14.8): the tasks linked to them.
 * Ticking and adding are task changes, so they work offline.
 */
export function PromisesCard({ person, promises }: { person: PersonDetail; promises: Promises }) {
  const today = todayIst();
  const waiting = useWaitingChanges();
  const { queueChange } = useSyncActions();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [lingering, setLingering] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const { open, kept } = withWaitingPromises(promises, person.id, waiting, today, lingering);

  const linger = (id: string, on: boolean) =>
    setLingering((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  async function setDone({ id, title }: ShownPromise, done: boolean) {
    setError(null);
    linger(id, done);
    try {
      await queueChange(done ? completeTask : uncompleteTask, { id, title });
      if (!done) return;
      toast("Done", {
        label: "Undo",
        onPress: () => {
          linger(id, false);
          void queueChange(uncompleteTask, { id, title }).catch(() => setError(SAVE_FAILED));
        },
      });
      setTimeout(() => linger(id, false), DONE_LINGER_MS);
    } catch {
      linger(id, false);
      setError(SAVE_FAILED);
    }
  }

  const row = (promise: ShownPromise, index: number) => (
    <TaskRow
      key={promise.id}
      task={promiseRow(promise, person.id, today)}
      today={today}
      first={index === 0}
      pillar={undefined}
      onToggle={(done) => void setDone(promise, done)}
      onOpen={() => router.push(`/tasks?view=${promise.completedAt ? "DONE" : "ALL"}`)}
      onAiBadge={() => undefined}
    />
  );

  return (
    <Card>
      <AppText variant="heading" strong accessibilityRole="header">
        Promised
      </AppText>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {open.length === 0 ? (
        <AppText tone="inkMuted">
          {kept.length === 0
            ? "Nothing promised yet. Add what you said you'd do."
            : "No open promises."}
        </AppText>
      ) : (
        <View>{open.map(row)}</View>
      )}
      {kept.length > 0 ? (
        <View>
          <AppText variant="small" strong tone="inkMuted" accessibilityRole="header">
            Kept
          </AppText>
          {kept.map(row)}
        </View>
      ) : null}
      {person.archivedAt ? null : (
        <Button label="Add a promise" variant="secondary" onPress={() => setAdding(true)} />
      )}
      <PromiseSheet open={adding} personId={person.id} onClose={() => setAdding(false)} />
    </Card>
  );
}

function PromiseSheet({
  open,
  personId,
  onClose,
}: {
  open: boolean;
  personId: string;
  onClose: () => void;
}) {
  const today = todayIst();
  const { queueChange } = useSyncActions();
  const toast = useToast();
  const saving = useSaving(open ? personId : null);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setTitle("");
      setDate("");
      setFields({});
      setFailed(false);
    }
  }

  function save() {
    const parsed = taskCreateSchema.safeParse({ title, dueDate: date.trim() || null, personId });
    if (!parsed.success) return setFields(firstErrors(parsed.error.issues));
    setFields({});
    setFailed(false);
    saving.run(() => queueChange(createTask, parsed.data), {
      saved: () => {
        toast("Promise added");
        onClose();
      },
      failed: () => setFailed(true),
    });
  }

  return (
    <Sheet
      open={open}
      title="Add a promise"
      onClose={() => void closeIfAllowed(title.trim() !== "" || date !== "", onClose)}
      busy={saving.pending}
      footer={<Button label="Add promise" fill loading={saving.pending} onPress={save} />}
    >
      {failed ? <Notice tone="danger">{SAVE_FAILED}</Notice> : null}
      <Field
        label="What did you promise?"
        value={title}
        maxLength={200}
        error={fields.title}
        onChangeText={setTitle}
      />
      <DateField
        label="Due date (optional)"
        value={date}
        error={fields.dueDate}
        shortcuts={[
          { label: "Today", value: today },
          { label: "Tomorrow", value: addDays(today, 1) },
          { label: "In a week", value: addDays(today, 7) },
          { label: "No date", value: "" },
        ]}
        onChange={setDate}
      />
    </Sheet>
  );
}

/** The open promises to tick while logging a contact, none chosen to begin with. */
export function PromiseChoices({
  open,
  chosen,
  onChange,
  disabled,
}: {
  open: readonly ShownPromise[];
  chosen: ReadonlySet<string>;
  onChange: (chosen: ReadonlySet<string>) => void;
  disabled: boolean;
}) {
  const today = todayIst();
  if (open.length === 0) return null;
  const toggle = (id: string) => {
    const next = new Set(chosen);
    if (!next.delete(id)) next.add(id);
    onChange(next);
  };
  return (
    <View>
      <AppText variant="small" strong accessibilityRole="header">
        Did you keep a promise? (optional)
      </AppText>
      <AppText variant="small" tone="inkMuted">
        Ticked ones are marked done.
      </AppText>
      {open.map((promise) => {
        const day = promiseDay(promise, today);
        const overdue = isOverdue(promise.dueDate, false, today);
        const due = day
          ? `${overdue ? "Overdue · " : ""}${formatRelativeDay(day, today)}`
          : undefined;
        return (
          <View key={promise.id} style={styles.choice}>
            <RoundCheck
              checked={chosen.has(promise.id)}
              label={`I kept '${promise.title}'${due ? `, ${due}` : ""}`}
              onChange={() => toggle(promise.id)}
            />
            {/* The words tick it too; TalkBack hears them from the check box. */}
            <Pressable
              accessible={false}
              importantForAccessibility="no-hide-descendants"
              disabled={disabled}
              style={styles.words}
              onPress={() => toggle(promise.id)}
            >
              <AppText>{promise.title}</AppText>
              {due ? (
                <AppText variant="small" tone={overdue ? "attention" : "inkMuted"}>
                  {due}
                </AppText>
              ) : null}
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  choice: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: size.rowH },
  words: { flex: 1, minHeight: size.touch, justifyContent: "center", gap: space[1] },
});
