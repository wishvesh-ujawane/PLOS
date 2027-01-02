import { addDays, formatDay } from "@/lib/dates";
import { WEEKDAY_SHORT, weekdaysLabel } from "@/lib/habits";
import { checkupCreateSchema, medicationCreateSchema } from "@/lib/validations/health";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { FilterChip } from "~/components/ui/Chip";
import { Field } from "~/components/ui/Field";
import { DateField, SwitchField } from "~/components/ui/Fields";
import { Notice } from "~/components/ui/Notice";
import { Sheet } from "~/components/ui/Sheet";
import { useToast } from "~/components/ui/Toast";
import { ChooseFirst, EditClashes, sayDay, sayOnOff } from "~/features/shared/ChangedElsewhere";
import { pick } from "~/features/shared/edits";
import { useEdits } from "~/features/shared/use-edits";
import { useSaving } from "~/features/shared/use-save-edit";
import { parseTime, timeText } from "~/features/shell/time";
import { closeIfAllowed } from "~/features/tasks/TaskSheets";
import { ApiError } from "~/lib/api/client";
import { space } from "~/lib/theme";
import { useHealthChanges } from "./hooks";
import type { Checkup, Medication } from "./schemas";

function firstErrors(
  issues: readonly { path: PropertyKey[]; message: string }[],
): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of issues) fields[String(issue.path[0])] ??= issue.message;
  return fields;
}

/** Add or edit a medicine (online-only). Times are typed like "8:00, 20:00". */
export function MedicineSheet({
  target,
  today,
  onClose,
}: {
  target: { medication: Medication | null } | null;
  today: string;
  onClose: () => void;
}) {
  const changes = useHealthChanges();
  const toast = useToast();
  const m = target?.medication ?? null;
  const edits = useEdits(
    {
      name: m?.name ?? "",
      dose: m?.dose ?? "",
      times: (m?.timesMin ?? []).map(timeText).join(", "),
      days: m?.daysOfWeek ?? [],
      startDate: m?.startDate ?? today,
      endDate: m?.endDate ?? "",
      active: m?.active ?? true,
      notes: m?.notes ?? "",
    },
    target ? (m?.id ?? "new") : null,
  );
  const { form, changed, patch, reopened } = edits;
  const saving = useSaving(target ? (m?.id ?? "new") : null);
  const [fields, setFields] = useState<Record<string, string>>({});
  if (reopened) setFields({});

  function save() {
    const times = form.times
      .split(/[,\s]+/)
      .filter(Boolean)
      .map(parseTime);
    if (times.some((t) => t === null || Number.isNaN(t)))
      return setFields({ timesMin: "Use times like 8:00, 20:00." });
    const parsed = medicationCreateSchema.safeParse({
      name: form.name,
      dose: form.dose,
      timesMin: times,
      daysOfWeek: [...form.days].sort((a, b) => a - b),
      startDate: form.startDate,
      endDate: form.endDate.trim() || null,
      active: form.active,
      notes: form.notes,
    });
    if (!parsed.success) return setFields(firstErrors(parsed.error.issues));
    // Only what was changed; the two dates go together, as the server checks their order.
    const keys = changed.flatMap((key): (keyof typeof parsed.data)[] =>
      key === "times"
        ? ["timesMin"]
        : key === "days"
          ? ["daysOfWeek"]
          : key === "startDate" || key === "endDate"
            ? ["startDate", "endDate"]
            : [key],
    );
    setFields({});
    saving.run(
      () =>
        changes.saveMedication.mutateAsync({
          from: m,
          body: m ? pick(parsed.data, keys) : parsed.data,
        }),
      {
        saved: (outcome) => {
          // The form stays open and asks which version to keep.
          if (outcome === "clash") return;
          toast("Saved");
          onClose();
        },
        failed: (err) =>
          setFields(
            err instanceof ApiError
              ? (err.fields ?? { name: err.message })
              : { name: "Couldn't save. Try again." },
          ),
      },
    );
  }

  return (
    <Sheet
      open={target !== null}
      title={m ? "Edit medicine" : "Add a medicine"}
      onClose={() => void closeIfAllowed(changed.length > 0, onClose)}
      busy={saving.pending}
      footer={
        <>
          <ChooseFirst edits={edits} />
          <Button
            label="Save medicine"
            fill
            disabled={m !== null && (changed.length === 0 || edits.changedElsewhere.length > 0)}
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
          dose: "dose",
          times: "times of day",
          days: ["days", (days) => weekdaysLabel(days) || "every day"],
          startDate: ["start date", sayDay],
          endDate: ["end date", sayDay],
          active: ["“Active” switch", sayOnOff],
          notes: "notes",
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
        label="Dose, as prescribed"
        value={form.dose}
        maxLength={120}
        error={fields.dose}
        onChangeText={(dose) => patch({ dose })}
      />
      <Field
        label="Times of day"
        hint="Like 8:00, 20:00"
        value={form.times}
        error={fields.timesMin}
        onChangeText={(times) => patch({ times })}
      />
      <View style={styles.group}>
        <AppText variant="small" strong>
          Days (none = every day)
        </AppText>
        <View style={styles.chips}>
          {WEEKDAY_SHORT.map((label, i) => (
            <FilterChip
              key={label}
              label={label}
              selected={form.days.includes(i + 1)}
              onPress={() =>
                patch({
                  days: form.days.includes(i + 1)
                    ? form.days.filter((d) => d !== i + 1)
                    : [...form.days, i + 1],
                })
              }
            />
          ))}
        </View>
      </View>
      <DateField
        label="Starts"
        value={form.startDate}
        error={fields.startDate}
        shortcuts={[{ label: "Today", value: today }]}
        onChange={(startDate) => patch({ startDate })}
      />
      <DateField
        label="Ends (optional)"
        value={form.endDate}
        error={fields.endDate}
        shortcuts={[
          { label: "In a week", value: addDays(today, 7) },
          { label: "No end", value: "" },
        ]}
        onChange={(endDate) => patch({ endDate })}
      />
      <SwitchField
        label="Active"
        description="Inactive medicines get no reminders."
        value={form.active}
        onChange={(active) => patch({ active })}
      />
      <Field
        label="Notes (optional)"
        value={form.notes}
        maxLength={500}
        multiline
        error={fields.notes}
        onChangeText={(notes) => patch({ notes })}
      />
    </Sheet>
  );
}

/** Add or edit a checkup (online-only). */
export function CheckupSheet({
  target,
  today,
  onClose,
}: {
  target: { checkup: Checkup | null } | null;
  today: string;
  onClose: () => void;
}) {
  const changes = useHealthChanges();
  const toast = useToast();
  const c = target?.checkup ?? null;
  const edits = useEdits(
    {
      type: c?.type ?? "",
      interval: c?.intervalMonths ? String(c.intervalMonths) : "",
      lastDoneOn: c?.lastDoneOn ?? "",
      nextDueOn: c?.nextDueOn ?? "",
      notes: c?.notes ?? "",
    },
    target ? (c?.id ?? "new") : null,
  );
  const { form, changed, patch, reopened } = edits;
  const saving = useSaving(target ? (c?.id ?? "new") : null);
  const [fields, setFields] = useState<Record<string, string>>({});
  if (reopened) setFields({});

  function save() {
    const interval = form.interval.trim();
    if (interval && !/^\d+$/.test(interval))
      return setFields({ intervalMonths: "Use whole months." });
    const parsed = checkupCreateSchema.safeParse({
      type: form.type,
      intervalMonths: interval ? Number(interval) : null,
      lastDoneOn: form.lastDoneOn.trim() || null,
      nextDueOn: form.nextDueOn.trim() || null,
      notes: form.notes,
    });
    if (!parsed.success) return setFields(firstErrors(parsed.error.issues));
    const keys = changed.map((key) => (key === "interval" ? "intervalMonths" : key));
    setFields({});
    saving.run(
      () =>
        changes.saveCheckup.mutateAsync({
          from: c,
          body: c ? pick(parsed.data, keys) : parsed.data,
        }),
      {
        saved: (outcome) => {
          // The form stays open and asks which version to keep.
          if (outcome === "clash") return;
          toast("Saved");
          onClose();
        },
        failed: (err) =>
          setFields(
            err instanceof ApiError
              ? (err.fields ?? { type: err.message })
              : { type: "Couldn't save. Try again." },
          ),
      },
    );
  }

  return (
    <Sheet
      open={target !== null}
      title={c ? "Edit checkup" : "Add a checkup"}
      onClose={() => void closeIfAllowed(changed.length > 0, onClose)}
      busy={saving.pending}
      footer={
        <>
          <ChooseFirst edits={edits} />
          <Button
            label="Save checkup"
            fill
            disabled={c !== null && (changed.length === 0 || edits.changedElsewhere.length > 0)}
            loading={saving.pending}
            onPress={save}
          />
        </>
      }
    >
      <EditClashes
        edits={edits}
        about={form.type}
        words={{
          type: "name",
          interval: ["interval", (months) => months && `every ${months} months`],
          lastDoneOn: ["last date", sayDay],
          nextDueOn: ["next due date", sayDay],
          notes: "notes",
        }}
      />
      <Field
        label="Checkup"
        hint="For example: Dental, Eye test"
        value={form.type}
        maxLength={120}
        error={fields.type}
        onChangeText={(type) => patch({ type })}
      />
      <Field
        label="Every how many months (optional)"
        value={form.interval}
        keyboardType="number-pad"
        maxLength={3}
        error={fields.intervalMonths}
        onChangeText={(interval) => patch({ interval })}
      />
      <DateField
        label="Last done (optional)"
        value={form.lastDoneOn}
        error={fields.lastDoneOn}
        shortcuts={[{ label: "Today", value: today }]}
        onChange={(lastDoneOn) => patch({ lastDoneOn })}
      />
      <DateField
        label="Next due (optional)"
        value={form.nextDueOn}
        error={fields.nextDueOn}
        shortcuts={[{ label: "In 6 months", value: addDays(today, 182) }]}
        onChange={(nextDueOn) => patch({ nextDueOn })}
      />
      <Field
        label="Notes (optional)"
        value={form.notes}
        maxLength={500}
        multiline
        error={fields.notes}
        onChangeText={(notes) => patch({ notes })}
      />
      {form.nextDueOn ? (
        <AppText
          variant="small"
          tone="inkMuted"
        >{`Due ${formatDay(form.nextDueOn, { today })}`}</AppText>
      ) : null}
    </Sheet>
  );
}

export { Notice };

const styles = StyleSheet.create({
  group: { gap: space[2] },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
});
