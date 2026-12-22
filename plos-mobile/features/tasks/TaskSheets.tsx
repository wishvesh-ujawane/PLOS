import { todayIst } from "@/lib/dates";
import { Trash2 } from "lucide-react-native";
import { useState } from "react";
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
import { useEdits } from "~/features/shared/use-edits";
import { ApiError } from "~/lib/api/client";
import { useSyncActions } from "~/lib/sync/provider";
import { isTempId } from "~/lib/sync/temp-ids";
import { size, space, useTheme } from "~/lib/theme";
import {
  checkTaskEdit,
  checkTaskForm,
  formFromTask,
  storedTaskForm,
  type TaskFormValues,
} from "./form";
import { useTask } from "./hooks";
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

function confirm(title: string, message: string, verb: string): Promise<boolean> {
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
async function closeIfAllowed(dirty: boolean, close: () => void) {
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

  async function save() {
    const checked = checkTaskForm(form, null, today);
    if (!checked.ok) return setFields(checked.fields);
    setFields({});
    setFailed(false);
    try {
      await queueChange(createTask, checked.body);
      toast("Task added");
      onClose();
    } catch {
      setFailed(true);
    }
  }

  return (
    <Sheet
      open={open}
      title="New task"
      onClose={() => void closeIfAllowed(dirty, onClose)}
      footer={<Button label="Add task" fill onPress={() => void save()} />}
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
 * Task details (DESIGN §14.3): a sheet on a phone. The form keeps only what the
 * owner changed: a refreshed task reaches every other field, and Save sends the
 * changed ones only.
 */
export function TaskDetailSheet({
  taskId,
  onClose,
  onComplete,
}: {
  taskId: string | null;
  onClose: () => void;
  onComplete: (task: TaskDetail) => void;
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
  if (edits.reopened) {
    setFields({});
    setFailed(false);
  }
  const dirty = edits.changed.length > 0;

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
    const ok = await run(() => queueChange(updateTask, { id: of.id, title, patch }), "Saved");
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
    <Sheet
      open={taskId !== null}
      title={task?.title ?? "Task"}
      onClose={() => void closeIfAllowed(dirty, onClose)}
      footer={
        task ? (
          <View style={styles.actions}>
            <Button label="Save changes" disabled={!dirty} onPress={() => void save(task)} />
            {task.completedAt === null ? (
              <Button label="Mark done" variant="secondary" onPress={() => void complete(task)} />
            ) : null}
          </View>
        ) : null
      }
    >
      {task ? (
        <View key={taskId} style={styles.editor}>
          {task.waiting ? <Notice>Changes to this task are waiting to sync.</Notice> : null}
          {failed ? <Notice tone="danger">{SAVE_FAILED}</Notice> : null}
          <TaskFields form={edits.form} today={today} fields={fields} onChange={edits.patch} />
          <Subtasks task={task} run={run} />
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
    </Sheet>
  );
}

function Subtasks({
  task,
  run,
}: {
  task: TaskDetail;
  run: (change: () => Promise<unknown>) => Promise<boolean>;
}) {
  const { colors } = useTheme();
  const { queueChange } = useSyncActions();
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | undefined>();

  async function add() {
    if (!title.trim()) return setError("Enter a subtask.");
    setError(undefined);
    if (await run(() => queueChange(addSubtask, { taskId: task.id, title: title.trim() }))) {
      setTitle("");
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
          setTitle(next);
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
