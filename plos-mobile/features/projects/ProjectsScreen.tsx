import { focusWarning, PROJECT_STAGES, STAGE_LABELS, TYPE_LABELS } from "@/lib/projects";
import { todayIst } from "@/lib/dates";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { StatusChip } from "~/components/ui/Chip";
import { EmptyState } from "~/components/ui/EmptyState";
import { ListRow } from "~/components/ui/ListRow";
import { Notice } from "~/components/ui/Notice";
import { useToast } from "~/components/ui/Toast";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { completeTask } from "~/features/tasks/offline";
import { TaskRow } from "~/features/tasks/TaskRow";
import { usePillarOptions } from "~/features/tasks/hooks";
import { ApiError } from "~/lib/api/client";
import { useSyncActions, useSyncStatus, useWaitingChanges } from "~/lib/sync/provider";
import { space } from "~/lib/theme";
import { doneTaskIds } from "~/features/board/waiting";
import { useProject, useProjectChanges, useProjectList } from "./hooks";
import { ProjectSheet } from "./ProjectSheet";
import type { Project } from "./schemas";

const ACTIVE = new Set(["FOCUS", "LIVE"]);

/** Projects (PRD FR-PRJ-01..02, DESIGN §14.3): by stage, "Focus now" first, with its warning. */
export function ProjectsScreen() {
  const { query, items } = useProjectList();
  const { online } = useSyncStatus();
  const [form, setForm] = useState<{ project: Project | null } | null>(null);
  const focusCount = items.filter((p) => p.stage === "FOCUS").length;
  const warning = focusWarning(focusCount, items.filter((p) => ACTIVE.has(p.stage)).length);

  return (
    <>
      <Button
        label="New project"
        disabled={!online}
        accessibilityHint={online ? undefined : "Needs a connection"}
        onPress={() => setForm({ project: null })}
      />
      {warning ? <Notice tone="attention">{warning}</Notice> : null}
      <QueryRegion
        query={{ ...query, data: query.data ? items : undefined }}
        what="your projects"
        isEmpty={(list) => list.length === 0}
        empty={
          <Card>
            <EmptyState
              title="No projects yet."
              explanation="Group related tasks under a project."
            />
          </Card>
        }
      >
        {(list) =>
          PROJECT_STAGES.map((stage) => {
            const group = list.filter((p) => p.stage === stage);
            if (group.length === 0) return null;
            return (
              <Card key={stage}>
                <AppText
                  variant="eyebrow"
                  strong
                  tone={stage === "FOCUS" ? "accent" : "inkMuted"}
                  accessibilityRole="header"
                >
                  {STAGE_LABELS[stage].toUpperCase()}
                </AppText>
                <View>
                  {group.map((p, index) => (
                    <ListRow
                      key={p.id}
                      first={index === 0}
                      title={`${p.emoji ? `${p.emoji} ` : ""}${p.title}`}
                      secondary={[
                        TYPE_LABELS[p.type],
                        `${p.taskCounts.open} open · ${p.taskCounts.done} done`,
                        p.waiting ? "Waiting to sync" : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                      onPress={() => router.push(`/projects/${p.id}`)}
                    />
                  ))}
                </View>
              </Card>
            );
          })
        }
      </QueryRegion>
      <ProjectSheet target={form} onClose={() => setForm(null)} />
    </>
  );
}

/** Project detail: stage, description, milestones, notes and open tasks (API §7.6). */
export function ProjectDetailScreen({ id }: { id: string }) {
  const today = todayIst();
  const { query, project } = useProject(id);
  const pillars = usePillarOptions();
  const waiting = useWaitingChanges();
  const { queueChange } = useSyncActions();
  const { online } = useSyncStatus();
  const changes = useProjectChanges();
  const toast = useToast();
  // Held in state: the sheet resets its form only when this object changes.
  const [editing, setEditing] = useState<{ project: Project } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const done = doneTaskIds(waiting);
  const pillarById = new Map((pillars.data ?? []).map((p) => [p.id, p]));

  function remove(p: Project) {
    Alert.alert(
      `Delete '${p.title}'?`,
      "Its tasks are kept, without a project. This can't be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () =>
            changes.remove.mutate(p.id, {
              onSuccess: () => {
                toast("Project deleted");
                router.back();
              },
              onError: (err) =>
                setError(err instanceof ApiError ? err.message : "Couldn't delete it. Try again."),
            }),
        },
      ],
    );
  }

  return (
    <QueryRegion
      query={{ ...query, data: project ?? undefined }}
      what="this project"
      isEmpty={() => false}
      empty={null}
    >
      {(p) => (
        <>
          <View style={styles.header}>
            <AppText variant="title" strong accessibilityRole="header">
              {`${p.emoji ? `${p.emoji} ` : ""}${p.title}`}
            </AppText>
            <View style={styles.row}>
              <StatusChip
                label={STAGE_LABELS[p.stage]}
                tone={p.stage === "FOCUS" ? "accent" : "neutral"}
              />
              <StatusChip label={TYPE_LABELS[p.type]} />
              {p.waiting ? <StatusChip label="Waiting to sync" /> : null}
            </View>
            {p.description ? <AppText tone="inkMuted">{p.description}</AppText> : null}
            <View style={styles.row}>
              <Button label="Edit" variant="secondary" onPress={() => setEditing({ project: p })} />
              <Button
                label="Delete"
                variant="destructive-ghost"
                disabled={!online}
                accessibilityHint={online ? undefined : "Needs a connection"}
                onPress={() => remove(p)}
              />
            </View>
          </View>
          {error ? <Notice tone="danger">{error}</Notice> : null}
          <Card>
            <AppText variant="heading" strong accessibilityRole="header">
              Open tasks
            </AppText>
            {p.tasks.length === 0 ? (
              <AppText tone="inkMuted">No open tasks in this project.</AppText>
            ) : (
              p.tasks.map((t, index) => (
                <TaskRow
                  key={t.id}
                  task={{
                    ...t,
                    completedAt: done.has(t.id) ? today : t.completedAt,
                    waiting: done.has(t.id),
                  }}
                  today={today}
                  first={index === 0}
                  pillar={t.pillarId ? pillarById.get(t.pillarId) : undefined}
                  onToggle={(on) => {
                    if (on)
                      void queueChange(completeTask, { id: t.id, title: t.title }).catch(() =>
                        setError("Couldn't save that on this phone. Try again."),
                      );
                  }}
                  onOpen={() => router.push("/tasks")}
                  onAiBadge={() => undefined}
                />
              ))
            )}
          </Card>
          <Card>
            <AppText variant="heading" strong accessibilityRole="header">
              Milestones
            </AppText>
            {p.milestones.length === 0 ? (
              <AppText tone="inkMuted">No milestones yet.</AppText>
            ) : (
              p.milestones.map((m, i) => <AppText key={`${i}-${m}`}>{`${i + 1}. ${m}`}</AppText>)
            )}
          </Card>
          {p.notes ? (
            <Card>
              <AppText variant="heading" strong accessibilityRole="header">
                Notes
              </AppText>
              <AppText>{p.notes}</AppText>
            </Card>
          ) : null}
          <ProjectSheet target={editing} onClose={() => setEditing(null)} />
        </>
      )}
    </QueryRegion>
  );
}

const styles = StyleSheet.create({
  header: { gap: space[3] },
  row: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
});
