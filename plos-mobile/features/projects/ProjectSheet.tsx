import { STAGE_LABELS, PROJECT_STAGES, PROJECT_TYPES, TYPE_LABELS } from "@/lib/projects";
import { useState } from "react";
import { View, StyleSheet } from "react-native";
import { Button } from "~/components/ui/Button";
import { Field } from "~/components/ui/Field";
import { ChoiceField } from "~/components/ui/Fields";
import { Notice } from "~/components/ui/Notice";
import { Sheet } from "~/components/ui/Sheet";
import { useToast } from "~/components/ui/Toast";
import { pick } from "~/features/shared/edits";
import { useEdits } from "~/features/shared/use-edits";
import { usePillarOptions } from "~/features/tasks/hooks";
import { ApiError } from "~/lib/api/client";
import { useSyncActions, useSyncStatus } from "~/lib/sync/provider";
import { space } from "~/lib/theme";
import { useProjectChanges } from "./hooks";
import {
  checkProjectForm,
  editProject,
  formFromProject,
  type Project,
  type ProjectFormValues,
} from "./schemas";

/** New or edit project (the web's ProjectFormDialog). Editing works offline; creating needs a connection. */
export function ProjectSheet({
  target,
  onClose,
}: {
  target: { project: Project | null } | null;
  onClose: () => void;
}) {
  const pillars = usePillarOptions();
  const { queueChange } = useSyncActions();
  const { online } = useSyncStatus();
  const changes = useProjectChanges();
  const toast = useToast();
  const project = target?.project ?? null;
  const { form, changed, patch, reopened } = useEdits(
    formFromProject(project),
    target ? (project?.id ?? "new") : null,
  );
  const [fields, setFields] = useState<Partial<Record<keyof ProjectFormValues, string>>>({});
  const [error, setError] = useState<string | null>(null);
  if (reopened) {
    setFields({});
    setError(null);
  }

  async function save() {
    const checked = checkProjectForm(form);
    if (!checked.ok) return setFields(checked.fields);
    setFields({});
    setError(null);
    if (project) {
      try {
        await queueChange(editProject, {
          id: project.id,
          title: checked.body.title,
          // Only what was changed, so a newer edit to another field stays.
          patch: pick(checked.body, changed),
        });
        toast("Saved");
        onClose();
      } catch {
        setError("Couldn't save that on this phone. Try again.");
      }
      return;
    }
    changes.create.mutate(checked.body, {
      onSuccess: () => {
        toast("Project added");
        onClose();
      },
      onError: (err) =>
        setError(err instanceof ApiError ? err.message : "Couldn't save. Try again."),
    });
  }

  return (
    <Sheet
      open={target !== null}
      title={project ? "Edit project" : "New project"}
      onClose={onClose}
      footer={
        <Button
          label={project ? "Save changes" : "Add project"}
          fill
          loading={changes.create.isPending}
          disabled={project ? changed.length === 0 : !online}
          accessibilityHint={!project && !online ? "Needs a connection" : undefined}
          onPress={() => void save()}
        />
      }
    >
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <View style={styles.row}>
        <View style={styles.emoji}>
          <Field
            label="Emoji"
            value={form.emoji}
            maxLength={16}
            error={fields.emoji}
            onChangeText={(emoji) => patch({ emoji })}
          />
        </View>
        <View style={styles.grow}>
          <Field
            label="Title"
            value={form.title}
            maxLength={200}
            error={fields.title}
            onChangeText={(title) => patch({ title })}
          />
        </View>
      </View>
      <ChoiceField
        label="Stage"
        value={form.stage}
        choices={PROJECT_STAGES.map((s) => ({ value: s, label: STAGE_LABELS[s] }))}
        onChange={(stage) => patch({ stage })}
      />
      <ChoiceField
        label="Type"
        value={form.type}
        choices={PROJECT_TYPES.map((t) => ({ value: t, label: TYPE_LABELS[t] }))}
        onChange={(type) => patch({ type })}
      />
      <ChoiceField
        label="Pillar (optional)"
        value={form.pillarId}
        choices={[
          { value: "", label: "No pillar" },
          ...(pillars.data ?? []).map((p) => ({ value: p.id, label: p.name })),
        ]}
        onChange={(pillarId) => patch({ pillarId })}
      />
      <Field
        label="Description (optional)"
        value={form.description}
        maxLength={500}
        multiline
        error={fields.description}
        onChangeText={(description) => patch({ description })}
      />
      <Field
        label="Milestones (optional)"
        hint="One per line"
        value={form.milestones}
        multiline
        error={fields.milestones}
        onChangeText={(milestones) => patch({ milestones })}
      />
      <Field
        label="Notes (optional)"
        value={form.notes}
        maxLength={10_000}
        multiline
        error={fields.notes}
        onChangeText={(notes) => patch({ notes })}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: space[3] },
  emoji: { width: space[7] + space[5] },
  grow: { flex: 1 },
});
