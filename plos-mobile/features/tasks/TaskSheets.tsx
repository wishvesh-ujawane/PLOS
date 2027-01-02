import { todayIst } from "@/lib/dates";
import { Trash2 } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { ErrorState } from "~/components/ui/ErrorState";
import { Field } from "~/components/ui/Field";
import { IconButton } from "~/components/ui/IconButton";
import { Notice } from "~/components/ui/Notice";
import { RoundCheck } from "~/components/ui/RoundCheck";
import { Sheet } from "~/components/ui/Sheet";
import { Skeleton } from "~/components/ui/Skeleton";
import { useToast } from "~/components/ui/Toast";
import { ChooseFirst, EditClashes, sayDay } from "~/features/shared/ChangedElsewhere";
import { useEdits } from "~/features/shared/use-edits";
import { useSaving } from "~/features/shared/use-save-edit";
import { SplitDetail } from "~/features/shell/SplitView";
import { ApiError } from "~/lib/api/client";
import { useSyncActions } from "~/lib/sync/provider";
import { isTempId } from "~/lib/sync/temp-ids";
import { size, space, useTheme } from "~/lib/theme";
import {
  checkTaskEdit,
  checkTaskForm,
  formFromTask,
  REPEAT_LABELS,
  storedTaskForm,
  type TaskFormValues,
} from "./form";
import { usePillarOptions, useProjectOptions, useTask } from "./hooks";
import {
  addSubtask,
  createTask,
  deleteSubtask,
  deleteTask,
  setSubtaskDone,
  updateTask,
} from "./offline";
import type { TaskDetail } from "./schemas";
import { TaskFields } from "./TaskFields";

type WaitingTask = TaskDetail & { waiting: boolean };
type FieldErrors = Partial<Record<keyof TaskFormValues, string>>;
const SAVE_FAILED = "Couldn't save that on this phone. Try again.";

/** A destructive action, asked about first (DESIGN §8.15). */
export function confirm(title: string, message: string, verb: string): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
        { text: verb, style: "destructive", onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

/** DESIGN §8.15: closing with unsaved changes asks first. */
export async function closeIfAllowed(dirty: boolean, close: () => void) {
  if (!dirty || (await confirm("Discard changes?", "Your changes won't be saved.", "Discard"))) {
    close();
  }
}

/** New task (DESIGN §14.3). Works offline: the task waits in the queue. */
export function NewTaskSheet({
  open,
  addToToday,
  onClose,
}: {
  open: boolean;
  addToToday: boolean;
  onClose: () => void;
}) {
  const today = todayIst();
  const blank = () => formFromTask(null, today, { today: addToToday });
  const [form, setForm] = useState<TaskFormValues>(blank);
  const [fields, setFields] = useState<FieldErrors>({});
  const [failed, setFailed] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  const saving = useSaving(open ? "new" : null);
  const { queueChange } = useSyncActions();
  const toast = useToast();
  // A fresh form each time the sheet opens (the web's useFormOnOpen).
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setForm(blank());
      setFields({});
      setFailed(false);
    }
  }
  const dirty = JSON.stringify(form) !== JSON.stringify(blank());

  function save() {
    const checked = checkTaskForm(form, null, today);
    if (!checked.ok) return setFields(checked.fields);
    setFields({});
    setFailed(false);
    saving.run(() => queueChange(createTask, checked.body), {
      saved: () => {
        toast("Task added");
        onClose();
      },
      failed: () => setFailed(true),
    });
  }

  return (
    <Sheet
      open={open}
      title="New task"
      onClose={() => void closeIfAllowed(dirty, onClose)}
      busy={saving.pending}
      footer={<Button label="Add task" fill loading={saving.pending} onPress={save} />}
    >
      {failed ? <Notice tone="danger">{SAVE_FAILED}</Notice> : null}
      <TaskFields
        form={form}
        today={today}
        fields={fields}
        onChange={(p) => setForm((f) => ({ ...f, ...p }))}
      />
    </Sheet>
  );
}

/**
 * Task details (DESIGN §14.3): a sheet on a phone, beside the list on a tablet. The
 * form keeps only what the owner changed: a refreshed task reaches every other field,
 * and Save sends the changed ones only.
 */
export function TaskDetailView({
  taskId,
  onClose,
  onComplete,
  onUnsaved,
}: {
  taskId: string | null;
  onClose: () => void;
  onComplete: (task: TaskDetail) => void;
  /** Whether something typed isn't saved, so opening another task can ask first. */
  onUnsaved: (unsaved: boolean) => void;
}) {
  const { colors } = useTheme();
  const today = todayIst();
  const { query, task: current } = useTask(taskId);
  // A task made on this phone changes its id when it's sent. Its last details stay
  // until the server's copy arrives, so what was typed isn't lost on the way.
  const [last, setLast] = useState<{ openId: string; task: WaitingTask } | null>(null);
  if (taskId && current && (last?.openId !== taskId || last.task !== current)) {
    setLast({ openId: taskId, task: current });
  }
  const beingSent = isTempId(taskId) && !query.isSuccess && last?.openId === taskId;
  const task = current ?? (beingSent ? last.task : null);

  const { queueChange } = useSyncActions();
  const toast = useToast();
  const edits = useEdits(formFromTask(task, today), taskId);
  const [fields, setFields] = useState<FieldErrors>({});
  const [failed, setFailed] = useState(false);
  const [subtask, setSubtask] = useState("");
  if (edits.reopened) {
    setFields({});
    setFailed(false);
    setSubtask("");
  }
  const pillars = usePillarOptions();
  const projects = useProjectOptions();
  const dirty = edits.changed.length > 0;
  const asking = edits.changedElsewhere.length > 0;
  const unsaved = dirty || subtask.trim() !== "";
  useEffect(() => onUnsaved(unsaved), [onUnsaved, unsaved]);

  async function run(change: () => Promise<unknown>, done?: string): Promise<boolean> {
    setFailed(false);
    try {
      await change();
      if (done) toast(done);
      return true;
    } catch {
      setFailed(true);
      return false;
    }
  }

  async function save(of: WaitingTask): Promise<boolean> {
    const checked = checkTaskEdit(edits.form, edits.changed, of, today);
    if (!checked.ok) {
      setFields(checked.fields);
      return false;
    }
    setFields({});
    const { title, patch } = checked;
    const ok = await run(
      () => queueChange(updateTask, { id: of.id, title, patch, from: of }),
      "Saved",
    );
    if (ok) edits.saved(edits.form, storedTaskForm(edits.form));
    return ok;
  }

  async function complete(of: WaitingTask) {
    // Marking it done closes the sheet, so what was typed is saved first.
    if (!dirty || (await save(of))) onComplete(of);
  }

  async function remove(of: WaitingTask) {
    const yes = await confirm(
      `Delete '${of.title}'?`,
      "Its subtasks are deleted too. This can't be undone.",
      "Delete",
    );
    if (!yes) return;
    if (await run(() => queueChange(deleteTask, { id: of.id, title: of.title }), "Task deleted")) {
      onClose();
    }
  }

  return (
    <SplitDetail
      itemId={taskId}
      title={task?.title ?? "Task"}
      nothing={{ title: "No task selected.", explanation: "Pick one to see and edit it here." }}
      onClose={() => void closeIfAllowed(unsaved, onClose)}
      footer={
        task ? (
          <>
            <ChooseFirst edits={edits} />
            <View style={styles.actions}>
              <Button
                label="Save changes"
                disabled={!dirty || asking}
                onPress={() => void save(task)}
              />
              {task.completedAt === null ? (
                <Button
                  label="Mark done"
                  variant="secondary"
                  // It saves what was typed first.
                  disabled={asking}
                  onPress={() => void complete(task)}
                />
              ) : null}
            </View>
          </>
        ) : null
      }
    >
      {task ? (
        <View key={taskId} style={styles.editor}>
          {task.waiting ? <Notice>Changes to this task are waiting to sync.</Notice> : null}
          {failed ? <Notice tone="danger">{SAVE_FAILED}</Notice> : null}
          <EditClashes
            edits={edits}
            about={task.title}
            words={{
              title: "title",
              notes: "notes",
              priority: "priority",
              dueDate: ["due date", sayDay],
              today: ["plan for today", (on) => (on ? "in Today" : "not in Today")],
              estimateMin: ["estimate", (minutes) => minutes && `${minutes} minutes`],
              repeatRule: ["repeat", (rule) => REPEAT_LABELS[rule]],
              pillarId: ["pillar", (id) => pillars.data?.find((p) => p.id === id)?.name ?? ""],
              projectId: ["project", (id) => projects.data?.find((p) => p.id === id)?.title ?? ""],
            }}
          />
          <TaskFields form={edits.form} today={today} fields={fields} onChange={edits.patch} />
          <Subtasks task={task} title={subtask} onTitle={setSubtask} run={run} />
          <View style={[styles.danger, { borderTopColor: colors.line }]}>
            <Button
              label="Delete task"
              variant="destructive-ghost"
              onPress={() => void remove(task)}
            />
          </View>
        </View>
      ) : query.isPending && query.fetchStatus === "fetching" ? (
        <Skeleton label="Loading the task" rows={4} />
      ) : query.isPending && query.fetchStatus === "paused" ? (
        <Notice>Connect once to load this task.</Notice>
      ) : query.isError && !(query.error instanceof ApiError && query.error.status === 404) ? (
        <ErrorState
          message="Couldn't load this task. Nothing was changed."
          onRetry={() => void query.refetch()}
        />
      ) : (
        <Notice tone="danger">This task doesn&apos;t exist or was deleted.</Notice>
      )}
    </SplitDetail>
  );
}

function Subtasks({
  task,
  title,
  onTitle,
  run,
}: {
  task: TaskDetail;
  /** The new subtask as typed. */
  title: string;
  onTitle: (title: string) => void;
  run: (change: () => Promise<unknown>) => Promise<boolean>;
}) {
  const { colors } = useTheme();
  const { queueChange } = useSyncActions();
  const [error, setError] = useState<string | undefined>();

  async function add() {
    if (!title.trim()) return setError("Enter a subtask.");
    setError(undefined);
    if (await run(() => queueChange(addSubtask, { taskId: task.id, title: title.trim() }))) {
      onTitle("");
    }
  }

  return (
    <View style={styles.subtasks}>
      <AppText variant="subheading" strong accessibilityRole="header">
        Subtasks
      </AppText>
      {task.subtasks.length === 0 ? (
        <AppText variant="small" tone="inkMuted">
          No subtasks yet.
        </AppText>
      ) : (
        task.subtasks.map((s, index) => (
          <View
            key={s.id}
            style={[
              styles.subtask,
              index > 0 && { borderTopWidth: size.border, borderTopColor: colors.line },
            ]}
          >
            <RoundCheck
              checked={s.completedAt !== null}
              label={`Mark '${s.title}' ${s.completedAt ? "not done" : "done"}`}
              onChange={(completed) =>
                void run(() => queueChange(setSubtaskDone, { id: s.id, title: s.title, completed }))
              }
            />
            <AppText
              tone={s.completedAt ? "inkMuted" : "ink"}
              style={[styles.subtaskTitle, s.completedAt ? styles.struck : null]}
            >
              {s.title}
            </AppText>
            <IconButton
              icon={Trash2}
              label={`Delete subtask '${s.title}'`}
              onPress={() =>
                void run(() => queueChange(deleteSubtask, { id: s.id, title: s.title }))
              }
            />
          </View>
        ))
      )}
      <Field
        label="Add a subtask"
        value={title}
        maxLength={200}
        error={error}
        returnKeyType="done"
        onSubmitEditing={() => void add()}
        onChangeText={(next) => {
          onTitle(next);
          if (error) setError(undefined);
        }}
      />
      <Button label="Add subtask" variant="secondary" onPress={() => void add()} />
    </View>
  );
}

const styles = StyleSheet.create({
  editor: { gap: space[5] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  subtasks: { gap: space[2] },
  subtask: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: size.rowH },
  subtaskTitle: { flex: 1 },
  struck: { textDecorationLine: "line-through" },
  danger: { borderTopWidth: size.border, paddingTop: space[4] },
});
