import { formatMinutes, istMinutes } from "@/lib/dates";
import { BLOCK_KINDS } from "@/lib/planning";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Field } from "~/components/ui/Field";
import { ChoiceField } from "~/components/ui/Fields";
import { Notice } from "~/components/ui/Notice";
import { RoundCheck } from "~/components/ui/RoundCheck";
import { Sheet } from "~/components/ui/Sheet";
import { useToast } from "~/components/ui/Toast";
import { useEdits } from "~/features/shared/use-edits";
import { useSaving } from "~/features/shared/use-save-edit";
import { closeIfAllowed } from "~/features/tasks/TaskSheets";
import { ApiError } from "~/lib/api/client";
import { useSyncActions, useSyncStatus } from "~/lib/sync/provider";
import { space } from "~/lib/theme";
import { changedBlock, checkBlockForm, formFromBlock, type BlockFormValues } from "./form";
import { usePlanningChanges } from "./hooks";
import { editBlock } from "./offline";
import { KIND_LABELS, type Block, type Proposal } from "./schemas";

const NEEDS_CONNECTION = "Needs a connection";

function errorText(err: unknown): string {
  return err instanceof ApiError ? err.message : "Couldn't save. Try again.";
}

/**
 * New or edit block (the web's BlockDialog). Editing works offline; adding
 * and deleting need a connection.
 */
export function BlockSheet({
  date,
  target,
  onClose,
}: {
  date: string;
  /** `{ block: null }` adds a block. */
  target: { block: Block | null } | null;
  onClose: () => void;
}) {
  const { queueChange } = useSyncActions();
  const { online } = useSyncStatus();
  const changes = usePlanningChanges(date);
  const toast = useToast();
  const block = target?.block ?? null;
  // A new block starts at the time the sheet was opened.
  const [openedAt, setOpenedAt] = useState(() => istMinutes());
  const openKey = target ? (block?.id ?? "new") : null;
  const { form, changed, patch, reopened } = useEdits(formFromBlock(block, openedAt), openKey);
  const saving = useSaving(openKey);
  const [fields, setFields] = useState<Partial<Record<keyof BlockFormValues, string>>>({});
  const [error, setError] = useState<string | null>(null);
  if (reopened) {
    setOpenedAt(istMinutes());
    setFields({});
    setError(null);
  }

  function save() {
    const checked = checkBlockForm(form);
    if (!checked.ok) return setFields(checked.fields);
    setFields({});
    setError(null);
    if (block) {
      saving.run(
        () =>
          queueChange(editBlock, {
            id: block.id,
            title: checked.body.title,
            patch: changedBlock(checked.body, changed),
          }),
        {
          saved: () => {
            toast("Saved");
            onClose();
          },
          failed: () => setError("Couldn't save that on this phone. Try again."),
        },
      );
      return;
    }
    saving.run(() => changes.addBlock.mutateAsync(checked.body), {
      saved: () => {
        toast("Block added");
        onClose();
      },
      failed: (err) => setError(errorText(err)),
    });
  }

  return (
    <Sheet
      open={target !== null}
      title={block ? "Edit block" : "New block"}
      onClose={() => void closeIfAllowed(changed.length > 0, onClose)}
      busy={saving.pending}
      footer={
        <Button
          label={block ? "Save changes" : "Add block"}
          fill
          loading={saving.pending && !changes.removeBlock.isPending}
          disabled={block ? changed.length === 0 : !online}
          accessibilityHint={!block && !online ? NEEDS_CONNECTION : undefined}
          onPress={save}
        />
      }
    >
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Field
        label="Title"
        value={form.title}
        maxLength={200}
        error={fields.title}
        onChangeText={(title) => patch({ title })}
      />
      <ChoiceField
        label="Type"
        value={form.kind}
        choices={BLOCK_KINDS.map((k) => ({ value: k, label: KIND_LABELS[k] }))}
        onChange={(kind) => patch({ kind })}
      />
      <View style={styles.times}>
        <View style={styles.grow}>
          <Field
            label="Starts"
            hint="Like 9:00"
            value={form.start}
            maxLength={5}
            keyboardType="numbers-and-punctuation"
            error={fields.start}
            onChangeText={(start) => patch({ start })}
          />
        </View>
        <View style={styles.grow}>
          <Field
            label="Ends"
            hint="Like 10:30"
            value={form.end}
            maxLength={5}
            keyboardType="numbers-and-punctuation"
            error={fields.end}
            onChangeText={(end) => patch({ end })}
          />
        </View>
      </View>
      {block ? (
        <Button
          label="Delete block"
          variant="destructive-ghost"
          disabled={!online}
          accessibilityHint={online ? undefined : NEEDS_CONNECTION}
          loading={changes.removeBlock.isPending}
          onPress={() =>
            saving.run(() => changes.removeBlock.mutateAsync(block.id), {
              saved: () => {
                toast("Block deleted");
                onClose();
              },
              failed: (err) => setError(errorText(err)),
            })
          }
        />
      ) : null}
    </Sheet>
  );
}

/** Put an unscheduled task in a slot (the web's ScheduleDialog). Online-only. */
export function ScheduleSheet({
  date,
  task,
  onClose,
}: {
  date: string;
  task: { id: string; title: string; estimateMin: number | null } | null;
  onClose: () => void;
}) {
  const changes = usePlanningChanges(date);
  const toast = useToast();
  const [form, setForm] = useState<BlockFormValues>(() => formFromBlock(null, istMinutes()));
  const [fields, setFields] = useState<Partial<Record<keyof BlockFormValues, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const saving = useSaving(task?.id ?? null);
  const [shownFor, setShownFor] = useState<typeof task>(null);
  if (task !== shownFor) {
    setShownFor(task);
    if (task) {
      const blank = formFromBlock(null, istMinutes());
      setForm({ ...blank, title: task.title });
      setFields({});
      setError(null);
    }
  }
  function save() {
    if (!task) return;
    const checked = checkBlockForm(form);
    if (!checked.ok) return setFields(checked.fields);
    const { startMin, endMin } = checked.body;
    saving.run(() => changes.schedule.mutateAsync({ taskId: task.id, startMin, endMin }), {
      saved: () => {
        toast(`Scheduled at ${formatMinutes(startMin)}`);
        onClose();
      },
      failed: (err) => setError(errorText(err)),
    });
  }
  return (
    <Sheet
      open={task !== null}
      title={`Schedule '${task?.title ?? ""}'`}
      onClose={onClose}
      busy={saving.pending}
    >
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <View style={styles.times}>
        <View style={styles.grow}>
          <Field
            label="Starts"
            value={form.start}
            maxLength={5}
            keyboardType="numbers-and-punctuation"
            error={fields.start}
            onChangeText={(start) => setForm((f) => ({ ...f, start }))}
          />
        </View>
        <View style={styles.grow}>
          <Field
            label="Ends"
            value={form.end}
            maxLength={5}
            keyboardType="numbers-and-punctuation"
            error={fields.end}
            onChangeText={(end) => setForm((f) => ({ ...f, end }))}
          />
        </View>
      </View>
      <Button label="Schedule" fill loading={saving.pending} onPress={save} />
    </Sheet>
  );
}

/**
 * Re-plan review (DESIGN §14.4a): each proposed change with its reason and a
 * checkbox; "Apply selected" or "Discard". Online-only.
 */
export function ReviewSheet({
  date,
  proposal,
  onClose,
}: {
  date: string;
  proposal: Proposal | null;
  onClose: () => void;
}) {
  const changes = usePlanningChanges(date);
  const toast = useToast();
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const saving = useSaving(proposal ? (proposal.proposalId ?? "empty") : null);
  const [shownFor, setShownFor] = useState<Proposal | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (proposal !== shownFor) {
    setShownFor(proposal);
    setPicked(new Set(proposal?.changes.map((c) => c.changeId) ?? []));
    setError(null);
  }
  function apply(ids: string[]) {
    const proposalId = proposal?.proposalId;
    if (!proposalId) return onClose();
    saving.run(() => changes.apply.mutateAsync({ proposalId, changeIds: ids }), {
      saved: () => {
        toast(ids.length > 0 ? "Plan updated" : "Discarded");
        onClose();
      },
      failed: (err) => setError(errorText(err)),
    });
  }
  return (
    <Sheet
      open={proposal !== null}
      title="Review the new plan"
      onClose={onClose}
      busy={saving.pending}
    >
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {proposal?.aiStatus === "FALLBACK" ? (
        <Notice>AI is paused, so this fills free time with today&apos;s tasks.</Notice>
      ) : null}
      {proposal && proposal.changes.length === 0 ? (
        <AppText tone="inkMuted">Nothing to change: your day already fits.</AppText>
      ) : null}
      {proposal?.changes.map((c) => (
        <View key={c.changeId} style={styles.change}>
          <RoundCheck
            checked={picked.has(c.changeId)}
            label={`Include '${c.title}'`}
            onChange={(on) =>
              setPicked((cur) => {
                const next = new Set(cur);
                if (on) next.add(c.changeId);
                else next.delete(c.changeId);
                return next;
              })
            }
          />
          <View style={styles.grow}>
            <AppText strong>{c.title}</AppText>
            <AppText variant="small">
              {c.before
                ? `${formatMinutes(c.before.startMin)} → ${formatMinutes(c.startMin)}–${formatMinutes(c.endMin)}`
                : `${formatMinutes(c.startMin)}–${formatMinutes(c.endMin)}`}
            </AppText>
            <AppText variant="small" tone="inkMuted">
              {c.reason}
            </AppText>
          </View>
        </View>
      ))}
      {proposal && proposal.unplaced.length > 0 ? (
        <AppText variant="small" tone="inkMuted">
          {`${proposal.unplaced.length} ${proposal.unplaced.length === 1 ? "task didn't" : "tasks didn't"} fit today.`}
        </AppText>
      ) : null}
      <Button
        label="Apply selected"
        fill
        loading={saving.pending}
        onPress={() => apply([...picked])}
      />
      <Button label="Discard" variant="ghost" onPress={() => apply([])} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  times: { flexDirection: "row", gap: space[3] },
  grow: { flex: 1 },
  change: { flexDirection: "row", gap: space[3], alignItems: "flex-start" },
});
