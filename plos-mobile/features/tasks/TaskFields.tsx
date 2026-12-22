import { addDays } from "@/lib/dates";
import { PRIORITIES, REPEAT_RULES } from "@/lib/tasks";
import { StyleSheet, View } from "react-native";
import { Field } from "~/components/ui/Field";
import { ChoiceField, DateField, SwitchField } from "~/components/ui/Fields";
import { space } from "~/lib/theme";
import { REPEAT_LABELS, type TaskFormValues } from "./form";
import { usePillarOptions, useProjectOptions } from "./hooks";

/** The task fields (the web's TaskFormFields, DESIGN §9). Errors come from the shared checks. */
export function TaskFields({
  form,
  today,
  fields,
  onChange,
}: {
  form: TaskFormValues;
  today: string;
  fields: Partial<Record<keyof TaskFormValues, string>>;
  onChange: (patch: Partial<TaskFormValues>) => void;
}) {
  const pillars = usePillarOptions();
  const projects = useProjectOptions();
  return (
    <View style={styles.fields}>
      <Field
        label="Title"
        value={form.title}
        maxLength={200}
        error={fields.title}
        onChangeText={(title) => onChange({ title })}
      />
      <SwitchField
        label="Add to Today"
        description="Shows the task in Today, without changing its due date."
        value={form.today}
        onChange={(value) => onChange({ today: value })}
      />
      <DateField
        label="Due date (optional)"
        value={form.dueDate}
        error={fields.dueDate}
        shortcuts={[
          { label: "Today", value: today },
          { label: "Tomorrow", value: addDays(today, 1) },
          { label: "In a week", value: addDays(today, 7) },
          { label: "No date", value: "" },
        ]}
        onChange={(dueDate) => onChange({ dueDate })}
      />
      <ChoiceField
        label="Priority"
        value={form.priority}
        error={fields.priority}
        choices={PRIORITIES.map((p) => ({ value: p, label: p }))}
        onChange={(priority) => onChange({ priority })}
      />
      <ChoiceField
        label="Repeat"
        value={form.repeatRule}
        error={fields.repeatRule}
        choices={REPEAT_RULES.map((r) => ({ value: r, label: REPEAT_LABELS[r] }))}
        onChange={(repeatRule) => onChange({ repeatRule })}
      />
      <Field
        label="Estimate in minutes (optional)"
        value={form.estimateMin}
        keyboardType="number-pad"
        maxLength={4}
        error={fields.estimateMin}
        onChangeText={(estimateMin) => onChange({ estimateMin })}
      />
      <ChoiceField
        label="Pillar (optional)"
        value={form.pillarId}
        error={fields.pillarId}
        choices={[
          { value: "", label: "No pillar" },
          ...(pillars.data ?? []).map((p) => ({ value: p.id, label: p.name })),
        ]}
        onChange={(pillarId) => onChange({ pillarId })}
      />
      <ChoiceField
        label="Project (optional)"
        value={form.projectId}
        error={fields.projectId}
        choices={[
          { value: "", label: "No project" },
          ...(projects.data ?? []).map((p) => ({ value: p.id, label: p.title })),
        ]}
        onChange={(projectId) => onChange({ projectId })}
      />
      <Field
        label="Notes (optional)"
        value={form.notes}
        multiline
        maxLength={10_000}
        error={fields.notes}
        onChangeText={(notes) => onChange({ notes })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fields: { gap: space[4] },
});
