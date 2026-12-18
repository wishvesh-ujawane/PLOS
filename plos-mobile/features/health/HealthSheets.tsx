import { addDays, formatDay } from "@/lib/dates";
import { WEEKDAY_SHORT } from "@/lib/habits";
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
import { parseTime, timeText } from "~/features/shell/time";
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
  const blank = {
    name: "",
    dose: "",
    times: "",
    days: [] as number[],
    startDate: today,
    endDate: "",
    active: true,
    notes: "",
  };
  const [form, setForm] = useState(blank);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [shownFor, setShownFor] = useState<typeof target>(null);
  if (target !== shownFor) {
    setShownFor(target);
    const m = target?.medication;
    setForm(
      m
        ? {
            name: m.name,
            dose: m.dose,
            times: m.timesMin.map(timeText).join(", "),
            days: m.daysOfWeek,
            startDate: m.startDate,
            endDate: m.endDate ?? "",
            active: m.active,
            notes: m.notes ?? "",
          }
        : blank,
    );
    setFields({});
  }
  const patch = (p: Partial<typeof blank>) => setForm((f) => ({ ...f, ...p }));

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
    changes.saveMedication.mutate(
      { id: target?.medication?.id ?? null, body: parsed.data },
      {
        onSuccess: () => {
          toast("Saved");
          onClose();
        },
        onError: (err) =>
          setFields({ name: err instanceof ApiError ? err.message : "Couldn't save. Try again." }),
      },
    );
  }

  return (
    <Sheet
      open={target !== null}
      title={target?.medication ? "Edit medicine" : "Add a medicine"}
      onClose={onClose}
    >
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
      <Button
        label="Save medicine"
        fill
        loading={changes.saveMedication.isPending}
        onPress={save}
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
  const blank = { type: "", interval: "", lastDoneOn: "", nextDueOn: "", notes: "" };
  const [form, setForm] = useState(blank);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [shownFor, setShownFor] = useState<typeof target>(null);
  if (target !== shownFor) {
    setShownFor(target);
    const c = target?.checkup;
    setForm(
      c
        ? {
            type: c.type,
            interval: c.intervalMonths ? String(c.intervalMonths) : "",
            lastDoneOn: c.lastDoneOn ?? "",
            nextDueOn: c.nextDueOn ?? "",
            notes: c.notes ?? "",
          }
        : blank,
    );
    setFields({});
  }
  const patch = (p: Partial<typeof blank>) => setForm((f) => ({ ...f, ...p }));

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
    changes.saveCheckup.mutate(
      { id: target?.checkup?.id ?? null, body: parsed.data },
      {
        onSuccess: () => {
          toast("Saved");
          onClose();
        },
        onError: (err) =>
          setFields({ type: err instanceof ApiError ? err.message : "Couldn't save. Try again." }),
      },
    );
  }

  return (
    <Sheet
      open={target !== null}
      title={target?.checkup ? "Edit checkup" : "Add a checkup"}
      onClose={onClose}
    >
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
      <Button label="Save checkup" fill loading={changes.saveCheckup.isPending} onPress={save} />
    </Sheet>
  );
}

export { Notice };

const styles = StyleSheet.create({
  group: { gap: space[2] },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
});
