import { formatDay, todayIst } from "@/lib/dates";
import { LEARNING_TYPES } from "@/lib/learning";
import { learningCreateSchema } from "@/lib/validations/learning";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { z } from "zod";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { StatusChip } from "~/components/ui/Chip";
import { EmptyState } from "~/components/ui/EmptyState";
import { Field } from "~/components/ui/Field";
import { ChoiceField, DateField, SwitchField } from "~/components/ui/Fields";
import { ListRow } from "~/components/ui/ListRow";
import { Notice } from "~/components/ui/Notice";
import { Progress } from "~/components/ui/Progress";
import { SegmentedControl } from "~/components/ui/SegmentedControl";
import { Sheet } from "~/components/ui/Sheet";
import { useToast } from "~/components/ui/Toast";
import { firstErrors } from "~/features/relations/RelationsScreen";
import { useCreateRequest } from "~/features/shared/use-create-request";
import { EditClashes } from "~/features/shared/ChangedElsewhere";
import { useEdits } from "~/features/shared/use-edits";
import { useSaving } from "~/features/shared/use-save-edit";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { closeIfAllowed } from "~/features/tasks/TaskSheets";
import { ApiError } from "~/lib/api/client";
import { withWaitingEdits } from "~/lib/sync/overlay";
import { useApi, useSyncActions, useSyncStatus, useWaitingChanges } from "~/lib/sync/provider";
import { space } from "~/lib/theme";
import {
  editLearning,
  learningEdits,
  learningListSchema,
  progressShare,
  STATUS_LABELS,
  TYPE_LABELS,
  type LearningItem,
} from "./schemas";

const KEY = ["learning"] as const;
const NEEDS_CONNECTION = "Needs a connection";
type ListView = "active" | "certifications" | "completed";
const closed = (i: LearningItem) => i.status === "COMPLETED" || i.status === "DROPPED";
const IN_VIEW: Record<ListView, (i: LearningItem) => boolean> = {
  active: (i) => !closed(i) && i.type !== "CERTIFICATION",
  certifications: (i) => !closed(i) && i.type === "CERTIFICATION",
  completed: closed,
};

function useLearning(includeArchived: boolean) {
  const api = useApi();
  const waiting = useWaitingChanges();
  const query = useQuery({
    queryKey: [...KEY, "list", { includeArchived }],
    queryFn: async ({ signal }) =>
      (
        await api.request(`/api/learning${includeArchived ? "?includeArchived=true" : ""}`, {
          schema: learningListSchema,
          signal,
        })
      ).data,
  });
  const items = useMemo(
    () => withWaitingEdits(query.data ?? [], waiting, learningEdits),
    [query.data, waiting],
  );
  return { query, items };
}

function useLearningChanges() {
  const api = useApi();
  const create = useCreateRequest();
  const client = useQueryClient();
  // Not waited for: a form is done when the server has answered.
  const refresh = () => {
    void client.invalidateQueries({ queryKey: KEY });
  };
  return {
    create: useMutation({
      mutationFn: (body: unknown) => create("/api/learning", body, z.unknown()),
      onSettled: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) =>
        api.request(`/api/learning/${id}`, { method: "DELETE", schema: z.unknown() }),
      onSettled: refresh,
    }),
  };
}

/** Learning (PRD FR-LRN-01..02, DESIGN §14.9): Active, Certifications, Completed. */
export function LearningScreen() {
  const today = todayIst();
  const [view, setView] = useState<ListView>("active");
  const [archived, setArchived] = useState(false);
  const { query, items } = useLearning(archived);
  const { online } = useSyncStatus();
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const open = items.find((i) => i.id === openId) ?? null;
  const shown = items.filter(IN_VIEW[view]);

  return (
    <>
      <Button
        label="Add to learning"
        disabled={!online}
        accessibilityHint={online ? undefined : NEEDS_CONNECTION}
        onPress={() => setAdding(true)}
      />
      <SegmentedControl
        label="Learning list"
        value={view}
        options={[
          { value: "active", label: "Active" },
          { value: "certifications", label: "Certifications" },
          { value: "completed", label: "Completed" },
        ]}
        onChange={setView}
      />
      <SwitchField label="Show archived" value={archived} onChange={setArchived} />
      <Card>
        <QueryRegion
          query={{ ...query, data: query.data ? shown : undefined }}
          what="your learning"
          isEmpty={(l) => l.length === 0}
          empty={
            <EmptyState
              title="Nothing here yet."
              explanation="Add a course, book, skill or certification."
            />
          }
        >
          {(list) =>
            list.map((i, index) => (
              <View key={i.id} style={styles.item}>
                <ListRow
                  first={index === 0}
                  title={i.title}
                  secondary={[
                    TYPE_LABELS[i.type],
                    i.provider,
                    i.totalUnits ? `${i.doneUnits ?? 0} of ${i.totalUnits}` : null,
                    i.examInDays !== null
                      ? `Exam ${i.examInDays === 0 ? "today" : `in ${i.examInDays} days`}`
                      : null,
                    i.voucherExpiresInDays !== null
                      ? `Voucher expires in ${i.voucherExpiresInDays} days`
                      : null,
                    i.archivedAt ? "Archived" : null,
                    i.waiting ? "Waiting to sync" : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  trailing={
                    i.status !== "ACTIVE" ? <StatusChip label={STATUS_LABELS[i.status]} /> : null
                  }
                  onPress={() => setOpenId(i.id)}
                />
                {closed(i) ? null : (
                  <Progress
                    label={`${i.title} progress`}
                    value={progressShare(i)}
                    caption={`${Math.round(progressShare(i) * 100)}%`}
                  />
                )}
              </View>
            ))
          }
        </QueryRegion>
      </Card>
      <LearningSheet item={open} today={today} onClose={() => setOpenId(null)} />
      <AddLearningSheet open={adding} today={today} onClose={() => setAdding(false)} />
    </>
  );
}

/** An item: progress, status, archive (offline) and delete (online). */
function LearningSheet({
  item,
  today,
  onClose,
}: {
  item: LearningItem | null;
  today: string;
  onClose: () => void;
}) {
  const { queueChange } = useSyncActions();
  const { online } = useSyncStatus();
  const changes = useLearningChanges();
  const toast = useToast();
  // Until it's typed in, the field follows the saved progress, so an old value is never saved back.
  const edits = useEdits(
    { value: String((item?.totalUnits ? item.doneUnits : item?.progress) ?? 0) },
    item?.id ?? null,
  );
  const {
    form: { value },
    patch,
    reopened,
  } = edits;
  const saving = useSaving(item?.id ?? null);
  const [error, setError] = useState<string | null>(null);
  if (reopened) setError(null);
  if (!item)
    return (
      <Sheet open={false} title="" onClose={onClose}>
        {null}
      </Sheet>
    );
  const byUnits = Boolean(item.totalUnits);
  /** `from` is given by the progress field; the buttons apply to the item as it is. */
  const edit = async (
    change: Parameters<typeof editLearning.build>[0]["patch"],
    done: string,
    from?: LearningItem,
  ): Promise<boolean> => {
    setError(null);
    try {
      await queueChange(editLearning, { id: item.id, title: item.title, patch: change, from });
      toast(done);
      return true;
    } catch {
      setError("Couldn't save that on this phone. Try again.");
      return false;
    }
  };
  const saveProgress = async () => {
    const n = Number(value);
    if (!/^\d+$/.test(value.trim()) || (!byUnits && n > 100))
      return setError(byUnits ? "Use a whole number." : "Use 0 to 100.");
    if (await edit(byUnits ? { doneUnits: n } : { progress: n }, "Progress saved", item))
      edits.saved(edits.form, { value: String(n) });
  };
  return (
    <Sheet
      open
      title={item.title}
      onClose={() => void closeIfAllowed(edits.changed.length > 0, onClose)}
      busy={saving.pending}
    >
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <EditClashes edits={edits} about={item.title} words={{ value: "progress" }} />
      <AppText tone="inkMuted">
        {[TYPE_LABELS[item.type], item.provider, item.level, STATUS_LABELS[item.status]]
          .filter(Boolean)
          .join(" · ")}
      </AppText>
      {item.examDate ? <AppText>{`Exam ${formatDay(item.examDate, { today })}`}</AppText> : null}
      {item.notes ? <AppText>{item.notes}</AppText> : null}
      <View style={styles.row}>
        <View style={styles.grow}>
          <Field
            label={byUnits ? `Done of ${item.totalUnits}` : "Progress (%)"}
            value={value}
            keyboardType="number-pad"
            maxLength={4}
            onChangeText={(next) => patch({ value: next })}
          />
        </View>
        <Button
          label="Save"
          variant="secondary"
          disabled={edits.changedElsewhere.length > 0}
          onPress={() => void saveProgress()}
        />
      </View>
      <View style={styles.actions}>
        {item.status !== "COMPLETED" ? (
          <Button
            label="Mark completed"
            variant="secondary"
            onPress={() => void edit({ status: "COMPLETED", completedOn: today }, "Completed")}
          />
        ) : null}
        {item.status === "ACTIVE" ? (
          <Button
            label="Pause"
            variant="ghost"
            onPress={() => void edit({ status: "PAUSED" }, "Paused")}
          />
        ) : null}
        {item.status !== "ACTIVE" ? (
          <Button
            label="Make active"
            variant="ghost"
            onPress={() => void edit({ status: "ACTIVE" }, "Active again")}
          />
        ) : null}
        {item.status !== "DROPPED" ? (
          <Button
            label="Drop"
            variant="ghost"
            onPress={() => void edit({ status: "DROPPED" }, "Dropped")}
          />
        ) : null}
        <Button
          label={item.archivedAt ? "Restore" : "Archive"}
          variant="ghost"
          onPress={() =>
            void edit({ archived: !item.archivedAt }, item.archivedAt ? "Restored" : "Archived")
          }
        />
        <Button
          label="Delete"
          variant="destructive-ghost"
          disabled={!online}
          accessibilityHint={online ? undefined : NEEDS_CONNECTION}
          onPress={() =>
            Alert.alert(`Delete '${item.title}'?`, "This can't be undone.", [
              { text: "Cancel", style: "cancel" },
              {
                text: "Delete",
                style: "destructive",
                onPress: () =>
                  saving.run(() => changes.remove.mutateAsync(item.id), {
                    saved: () => {
                      toast("Deleted");
                      onClose();
                    },
                    failed: (err) =>
                      setError(
                        err instanceof ApiError ? err.message : "Couldn't delete. Try again.",
                      ),
                  }),
              },
            ])
          }
        />
      </View>
    </Sheet>
  );
}

function AddLearningSheet({
  open,
  today,
  onClose,
}: {
  open: boolean;
  today: string;
  onClose: () => void;
}) {
  const changes = useLearningChanges();
  const toast = useToast();
  const blank = {
    title: "",
    type: "COURSE" as LearningItem["type"],
    provider: "",
    total: "",
    examDate: "",
  };
  const saving = useSaving(open ? "new" : null);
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
    const total = form.total.trim();
    if (total && !/^\d+$/.test(total)) return setFields({ totalUnits: "Use a whole number." });
    const parsed = learningCreateSchema.safeParse({
      title: form.title,
      type: form.type,
      provider: form.provider,
      totalUnits: total ? Number(total) : null,
      examDate: form.examDate.trim() || null,
      startedOn: today,
    });
    if (!parsed.success) return setFields(firstErrors(parsed.error.issues));
    setFields({});
    saving.run(() => changes.create.mutateAsync(parsed.data), {
      saved: () => {
        toast("Added");
        onClose();
      },
      failed: (err) =>
        setFields({ title: err instanceof ApiError ? err.message : "Couldn't save. Try again." }),
    });
  }
  return (
    <Sheet
      open={open}
      title="Add to learning"
      onClose={() => void closeIfAllowed(JSON.stringify(form) !== JSON.stringify(blank), onClose)}
      busy={saving.pending}
      footer={<Button label="Add" fill loading={saving.pending} onPress={save} />}
    >
      <Field
        label="Title"
        value={form.title}
        maxLength={200}
        error={fields.title}
        onChangeText={(title) => patch({ title })}
      />
      <ChoiceField
        label="Type"
        value={form.type}
        choices={LEARNING_TYPES.map((t) => ({ value: t, label: TYPE_LABELS[t] }))}
        onChange={(type) => patch({ type })}
      />
      <Field
        label="Provider or author (optional)"
        value={form.provider}
        maxLength={200}
        onChangeText={(provider) => patch({ provider })}
      />
      <Field
        label="Chapters, modules or lessons (optional)"
        value={form.total}
        keyboardType="number-pad"
        maxLength={4}
        error={fields.totalUnits}
        onChangeText={(t) => patch({ total: t })}
      />
      {form.type === "CERTIFICATION" ? (
        <DateField
          label="Exam date (optional)"
          value={form.examDate}
          error={fields.examDate}
          shortcuts={[{ label: "No date", value: "" }]}
          onChange={(examDate) => patch({ examDate })}
        />
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  item: { gap: space[1], paddingBottom: space[2] },
  row: { flexDirection: "row", alignItems: "flex-end", gap: space[2] },
  grow: { flex: 1 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
});
