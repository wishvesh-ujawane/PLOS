import { formatDay, todayIst, weekStart } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import {
  BUSINESS_STATUSES,
  BUSINESS_TYPES,
  STAGE_LABELS,
  STATUS_LABELS,
  TYPE_LABELS,
  nextStage,
  slugify,
} from "@/lib/businesses";
import { businessCreateSchema, businessUpdateSchema } from "@/lib/validations/business";
import { router } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { StatusChip } from "~/components/ui/Chip";
import { EmptyState } from "~/components/ui/EmptyState";
import { Field } from "~/components/ui/Field";
import { ChoiceField, SwitchField } from "~/components/ui/Fields";
import { ListRow } from "~/components/ui/ListRow";
import { Notice } from "~/components/ui/Notice";
import { RoundCheck } from "~/components/ui/RoundCheck";
import { Sheet } from "~/components/ui/Sheet";
import { useToast } from "~/components/ui/Toast";
import { firstErrors } from "~/features/relations/RelationsScreen";
import { ChooseFirst, EditClashes } from "~/features/shared/ChangedElsewhere";
import { pick } from "~/features/shared/edits";
import { useEdits } from "~/features/shared/use-edits";
import { useSaving } from "~/features/shared/use-save-edit";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { closeIfAllowed } from "~/features/tasks/TaskSheets";
import { ApiError } from "~/lib/api/client";
import { useSyncActions, useSyncStatus } from "~/lib/sync/provider";
import { space } from "~/lib/theme";
import { useBusiness, useBusinessChanges, useBusinesses } from "./hooks";
import { editBusiness, recordKpi, setChecklistDone, type BusinessDetail } from "./schemas";

const NEEDS_CONNECTION = "Needs a connection";
const SAVE_FAILED = "Couldn't save that on this phone. Try again.";
const errorText = (err: unknown) =>
  err instanceof ApiError ? err.message : "Couldn't do that. Try again.";

/** Businesses (PRD FR-BIZ-*): each with its stage, north star and last 30 days, and the second income. */
export function BusinessesScreen() {
  const [archived, setArchived] = useState(false);
  const { query, items, secondIncome } = useBusinesses(archived);
  const { online } = useSyncStatus();
  const [adding, setAdding] = useState(false);
  return (
    <>
      <Button
        label="New business"
        disabled={!online}
        accessibilityHint={online ? undefined : NEEDS_CONNECTION}
        onPress={() => setAdding(true)}
      />
      {secondIncome ? (
        <Card>
          <AppText tone="inkMuted">Second income, last 30 days</AppText>
          <AppText variant="title" strong>
            {formatMoney(secondIncome.last30Days)}
            {secondIncome.target ? ` of ${formatMoney(secondIncome.target)}` : ""}
          </AppText>
        </Card>
      ) : null}
      <SwitchField label="Show archived" value={archived} onChange={setArchived} />
      <Card>
        <QueryRegion
          query={{ ...query, data: query.data ? items : undefined }}
          what="your businesses"
          isEmpty={(l) => l.length === 0}
          empty={
            <EmptyState
              title="No businesses yet."
              explanation="Track each side business from idea to revenue."
            />
          }
        >
          {(list) =>
            list.map((b, index) => (
              <ListRow
                key={b.id}
                first={index === 0}
                title={b.name}
                secondary={[
                  `${STAGE_LABELS[b.stage]} · ${STATUS_LABELS[b.status]}`,
                  b.northStar
                    ? `${b.northStar.name}: ${b.northStar.value ?? "—"}${b.northStar.target !== null ? ` of ${b.northStar.target}` : ""} ${b.northStar.unit}`
                    : null,
                  `Profit 30 days ${formatMoney(b.profitLast30)}`,
                  b.waiting ? "Waiting to sync" : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                onPress={() => router.push(`/businesses/${b.id}`)}
              />
            ))
          }
        </QueryRegion>
      </Card>
      <NewBusinessSheet open={adding} onClose={() => setAdding(false)} />
    </>
  );
}

function NewBusinessSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const changes = useBusinessChanges(null);
  const toast = useToast();
  const saving = useSaving(open ? "new" : null);
  const [name, setName] = useState("");
  const [type, setType] = useState<(typeof BUSINESS_TYPES)[number]>("SAAS");
  const [fields, setFields] = useState<Record<string, string>>({});
  return (
    <Sheet open={open} title="New business" onClose={onClose} busy={saving.pending}>
      <Field
        label="Name"
        value={name}
        maxLength={120}
        error={fields.name ?? fields.slug}
        onChangeText={setName}
      />
      <ChoiceField
        label="Type"
        value={type}
        choices={BUSINESS_TYPES.map((t) => ({ value: t, label: TYPE_LABELS[t] }))}
        onChange={setType}
      />
      <Button
        label="Add business"
        fill
        loading={saving.pending}
        onPress={() => {
          const parsed = businessCreateSchema.safeParse({ name, slug: slugify(name), type });
          if (!parsed.success) return setFields(firstErrors(parsed.error.issues));
          setFields({});
          saving.run(() => changes.create.mutateAsync(parsed.data), {
            saved: () => {
              toast("Business added");
              setName("");
              onClose();
            },
            failed: (err) => setFields({ name: errorText(err) }),
          });
        }}
      />
    </Sheet>
  );
}

/** A business (`/businesses/[id]`): checklist, KPIs, profit and loss, linked work and next steps. */
export function BusinessScreen({ id }: { id: string }) {
  const { query, business } = useBusiness(id);
  return (
    <QueryRegion
      query={{ ...query, data: business ?? undefined }}
      what="this business"
      isEmpty={() => false}
      empty={null}
    >
      {(b) => <BusinessBody business={b} />}
    </QueryRegion>
  );
}

function BusinessBody({ business: b }: { business: BusinessDetail & { waiting: boolean } }) {
  const today = todayIst();
  const week = weekStart(today);
  const { queueChange } = useSyncActions();
  const { online } = useSyncStatus();
  const changes = useBusinessChanges(b.id);
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [kpiValues, setKpiValues] = useState<Record<string, string>>({});
  const [newItem, setNewItem] = useState("");
  const upcoming = nextStage(b.stage);
  const stageItems = b.checklist.filter((c) => c.stage === b.stage);

  const run = async (change: () => Promise<unknown>, done?: string) => {
    setError(null);
    try {
      await change();
      if (done) toast(done);
    } catch {
      setError(SAVE_FAILED);
    }
  };

  return (
    <>
      <View style={styles.header}>
        <AppText variant="title" strong accessibilityRole="header">
          {b.name}
        </AppText>
        <View style={styles.row}>
          <StatusChip label={STAGE_LABELS[b.stage]} tone="accent" />
          <StatusChip label={STATUS_LABELS[b.status]} />
          <StatusChip label={TYPE_LABELS[b.type]} />
          {b.archivedAt ? <StatusChip label="Archived" /> : null}
          {b.waiting ? <StatusChip label="Waiting to sync" /> : null}
        </View>
        {b.pitch ? <AppText tone="inkMuted">{b.pitch}</AppText> : null}
        {b.lastActivityAt ? (
          <AppText
            variant="small"
            tone="inkMuted"
          >{`Last activity ${formatDay(b.lastActivityAt.slice(0, 10), { today })}`}</AppText>
        ) : null}
        <View style={styles.row}>
          <Button label="Edit" variant="secondary" onPress={() => setEditing(true)} />
          {upcoming ? (
            <Button
              label={`Move to ${STAGE_LABELS[upcoming]}`}
              variant="ghost"
              disabled={!online}
              accessibilityHint={online ? undefined : NEEDS_CONNECTION}
              onPress={() =>
                changes.stage.mutate(upcoming, {
                  onSuccess: () => toast(`Moved to ${STAGE_LABELS[upcoming]}`),
                  onError: (e) => setError(errorText(e)),
                })
              }
            />
          ) : null}
          <Button
            label={b.archivedAt ? "Restore" : "Archive"}
            variant="ghost"
            onPress={() =>
              void run(
                () =>
                  queueChange(editBusiness, {
                    id: b.id,
                    name: b.name,
                    patch: { archived: !b.archivedAt },
                  }),
                b.archivedAt ? "Restored" : "Archived",
              )
            }
          />
        </View>
      </View>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Card>
        <AppText variant="heading" strong accessibilityRole="header">
          {`${STAGE_LABELS[b.stage]} checklist`}
        </AppText>
        {stageItems.length === 0 ? (
          <AppText tone="inkMuted">Nothing on this stage&apos;s checklist.</AppText>
        ) : null}
        {stageItems.map((c) => (
          <View key={c.id} style={styles.item}>
            <RoundCheck
              checked={c.doneAt !== null}
              label={`'${c.text}' ${c.doneAt ? "not done" : "done"}`}
              onChange={(done) =>
                void run(() => queueChange(setChecklistDone, { id: c.id, text: c.text, done }))
              }
            />
            <AppText style={styles.grow}>{c.text}</AppText>
          </View>
        ))}
        <View style={styles.item}>
          <View style={styles.grow}>
            <Field label="Add an item" value={newItem} maxLength={200} onChangeText={setNewItem} />
          </View>
          <Button
            label="Add"
            variant="secondary"
            disabled={!online || !newItem.trim()}
            accessibilityHint={online ? undefined : NEEDS_CONNECTION}
            onPress={() =>
              changes.addChecklist.mutate(
                { stage: b.stage, text: newItem.trim() },
                {
                  onSuccess: () => setNewItem((now) => (now === newItem ? "" : now)),
                  onError: (e) => setError(errorText(e)),
                },
              )
            }
          />
        </View>
      </Card>
      <Card>
        <AppText variant="heading" strong accessibilityRole="header">
          KPIs
        </AppText>
        {b.kpis.filter((k) => !k.archivedAt).length === 0 ? (
          <AppText tone="inkMuted">No KPIs yet. Add them on the web.</AppText>
        ) : null}
        {b.kpis
          .filter((k) => !k.archivedAt)
          .map((k) => {
            const thisWeek = k.entries.find((e) => e.weekStart === week);
            const last = k.entries.at(-1);
            return (
              <View key={k.id} style={styles.kpi}>
                <AppText
                  strong
                >{`${k.name}${b.northStarKpiId === k.id ? " (north star)" : ""}`}</AppText>
                <AppText variant="small" tone="inkMuted">
                  {`${last ? `Latest ${last.value} ${k.unit}` : "No values yet"}${k.target !== null ? ` · target ${k.target} ${k.unit}` : ""}`}
                </AppText>
                <View style={styles.item}>
                  <View style={styles.grow}>
                    <Field
                      label={`This week (${k.unit})`}
                      accessibilityLabel={`${k.name}, this week (${k.unit})`}
                      value={kpiValues[k.id] ?? (thisWeek ? String(thisWeek.value) : "")}
                      keyboardType="decimal-pad"
                      onChangeText={(v) => setKpiValues((cur) => ({ ...cur, [k.id]: v }))}
                    />
                  </View>
                  <Button
                    label="Save"
                    accessibilityLabel={`Save ${k.name}`}
                    variant="secondary"
                    onPress={() => {
                      const value = Number((kpiValues[k.id] ?? "").replace(",", "."));
                      if (!kpiValues[k.id]?.trim() || !Number.isFinite(value))
                        return setError(`Enter a number for ${k.name}.`);
                      void run(
                        () =>
                          queueChange(recordKpi, {
                            id: k.id,
                            name: k.name,
                            weekStart: week,
                            value,
                          }),
                        `${k.name} saved`,
                      );
                    }}
                  />
                </View>
              </View>
            );
          })}
      </Card>
      {b.profitAndLoss.length > 0 ? (
        <Card>
          <AppText variant="heading" strong accessibilityRole="header">
            Profit and loss
          </AppText>
          {b.profitAndLoss.map((m) => (
            <View
              key={m.month}
              style={styles.pl}
              accessible
              accessibilityLabel={`${m.month}: income ${formatMoney(m.income)}, expenses ${formatMoney(m.expenses)}, profit ${formatMoney(m.profit)}`}
            >
              <AppText variant="small" tone="inkMuted" style={styles.grow}>
                {m.month}
              </AppText>
              <AppText variant="small">{formatMoney(m.income)}</AppText>
              <AppText variant="small">{formatMoney(m.expenses)}</AppText>
              <AppText variant="small" strong>
                {formatMoney(m.profit)}
              </AppText>
            </View>
          ))}
        </Card>
      ) : null}
      {b.projects.length > 0 || b.tasks.length > 0 ? (
        <Card>
          <AppText variant="heading" strong accessibilityRole="header">
            Linked work
          </AppText>
          {b.projects.map((p, index) => (
            <ListRow
              key={p.id}
              first={index === 0}
              title={p.title}
              secondary="Project"
              onPress={() => router.push(`/projects/${p.id}`)}
            />
          ))}
          {b.tasks.map((t) => (
            <ListRow
              key={t.id}
              title={t.title}
              secondary={t.dueDate ? `Task · due ${formatDay(t.dueDate, { today })}` : "Task"}
            />
          ))}
        </Card>
      ) : null}
      <Card>
        <AppText variant="heading" strong accessibilityRole="header">
          Next steps
        </AppText>
        {b.nextSteps.map((s) => (
          <ListRow
            key={s.id}
            title={s.title}
            secondary={s.reason ?? undefined}
            onPress={() => router.push("/approvals")}
          />
        ))}
        <Button
          label="Suggest next steps"
          variant="secondary"
          disabled={!online}
          loading={changes.nextSteps.isPending}
          accessibilityHint={online ? undefined : NEEDS_CONNECTION}
          onPress={() =>
            changes.nextSteps.mutate(undefined, {
              onSuccess: (r) =>
                toast(
                  r.proposals.length > 0
                    ? `${r.proposals.length} suggestions are waiting`
                    : "Nothing new to suggest",
                  r.proposals.length > 0
                    ? { label: "Review", onPress: () => router.push("/approvals") }
                    : undefined,
                ),
              onError: (e) => setError(errorText(e)),
            })
          }
        />
      </Card>
      <EditBusinessSheet open={editing} business={b} onClose={() => setEditing(false)} />
    </>
  );
}

/** Edits a business. Only the changed fields are sent, so a newer edit to another one stays. */
function EditBusinessSheet({
  open,
  business,
  onClose,
}: {
  open: boolean;
  business: BusinessDetail;
  onClose: () => void;
}) {
  const { queueChange } = useSyncActions();
  const toast = useToast();
  const edits = useEdits(
    {
      name: business.name,
      url: business.url ?? "",
      pitch: business.pitch ?? "",
      status: business.status,
    },
    open ? business.id : null,
  );
  const { form, changed, patch, reopened } = edits;
  const saving = useSaving(open ? business.id : null);
  const [fields, setFields] = useState<Record<string, string>>({});
  if (reopened) setFields({});
  function save() {
    const parsed = businessUpdateSchema.safeParse({
      name: form.name,
      url: form.url,
      pitch: form.pitch,
      status: form.status,
    });
    if (!parsed.success) return setFields(firstErrors(parsed.error.issues));
    saving.run(
      () =>
        queueChange(editBusiness, {
          id: business.id,
          name: form.name.trim(),
          patch: pick(parsed.data, changed),
          from: business,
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
      title="Edit business"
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
          url: "website",
          pitch: "pitch",
          status: ["status", (status) => STATUS_LABELS[status]],
        }}
      />
      <Field
        label="Name"
        value={form.name}
        maxLength={120}
        error={fields.name}
        onChangeText={(name) => patch({ name })}
      />
      <Field
        label="Website (optional)"
        value={form.url}
        keyboardType="url"
        autoCapitalize="none"
        error={fields.url}
        onChangeText={(url) => patch({ url })}
      />
      <Field
        label="Pitch (optional)"
        value={form.pitch}
        maxLength={200}
        multiline
        error={fields.pitch}
        onChangeText={(pitch) => patch({ pitch })}
      />
      <ChoiceField
        label="Status"
        value={form.status}
        choices={BUSINESS_STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] }))}
        onChange={(status) => patch({ status })}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  header: { gap: space[3] },
  row: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  item: { flexDirection: "row", alignItems: "flex-end", gap: space[2] },
  grow: { flex: 1 },
  kpi: { gap: space[1], paddingVertical: space[2] },
  pl: { flexDirection: "row", gap: space[3] },
});
