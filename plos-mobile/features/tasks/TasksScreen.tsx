import { todayIst } from "@/lib/dates";
import { DUE_GROUP_LABELS, dueGroup, TASK_VIEWS, type DueGroup, type TaskView } from "@/lib/tasks";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Alert, ScrollView, StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { FilterChip } from "~/components/ui/Chip";
import { EmptyState } from "~/components/ui/EmptyState";
import { MenuSheet } from "~/components/ui/MenuSheet";
import { Notice } from "~/components/ui/Notice";
import { ScrollTabs } from "~/components/ui/ScrollTabs";
import { useToast } from "~/components/ui/Toast";
import { choiceFrom } from "~/features/shell/links";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { SplitView, useTwoPanes } from "~/features/shell/SplitView";
import { ApiError } from "~/lib/api/client";
import { useSyncActions, useSyncStatus } from "~/lib/sync/provider";
import { space } from "~/lib/theme";
import { useAiAction, usePillarOptions, useTaskList } from "./hooks";
import { completeTask, uncompleteTask } from "./offline";
import type { Task } from "./schemas";
import { closeIfAllowed, NewTaskSheet, TaskDetailView } from "./TaskSheets";
import { TaskRow } from "./TaskRow";
import type { TaskFilters, TaskRowData } from "./waiting";

const VIEWS: readonly { value: TaskView; label: string }[] = [
  { value: "TODAY", label: "Today" },
  { value: "WEEK", label: "Week" },
  { value: "OVERDUE", label: "Overdue" },
  { value: "INBOX", label: "Inbox" },
  { value: "ALL", label: "All" },
  { value: "DONE", label: "Done" },
];

const EMPTY: Record<TaskView, { title: string; explanation: string }> = {
  TODAY: { title: "Nothing for today.", explanation: "Add a task, or plan one for today." },
  WEEK: { title: "Nothing due this week.", explanation: "Tasks due in the next 7 days show here." },
  OVERDUE: { title: "Nothing overdue.", explanation: "You're all caught up." },
  INBOX: { title: "Inbox is empty.", explanation: "Tasks with no date and no project land here." },
  ALL: { title: "No open tasks.", explanation: "Add your first task." },
  DONE: { title: "Nothing done yet.", explanation: "Completed tasks show here." },
};

const GROUP_ORDER: DueGroup[] = ["OVERDUE", "TODAY", "TOMORROW", "THIS_WEEK", "LATER", "NO_DATE"];
/** A ticked row stays in place this long before it leaves the view (DESIGN §8.4). */
const DONE_LINGER_MS = 2000;
const SAVE_FAILED = "Couldn't save that on this phone. Try again.";

/**
 * Tasks (PRD §7.5, DESIGN §14.3): the Today tab. Ticking, editing and adding work
 * offline. On a tablet the open task sits beside the list.
 */
export function TasksScreen() {
  const today = todayIst();
  // The view is in the route, as on the web, so a link can open one (`/tasks?view=OVERDUE`).
  const params = useLocalSearchParams<{ view?: string }>();
  const view = choiceFrom(params.view, TASK_VIEWS, "TODAY");
  const setView = (next: TaskView) => router.setParams({ view: next });
  const [filters, setFilters] = useState<TaskFilters>({});
  const [lingering, setLingering] = useState<ReadonlySet<string>>(new Set());
  const { query, rows } = useTaskList(view, filters, lingering);
  const pillars = usePillarOptions();
  const { queueChange } = useSyncActions();
  const { online } = useSyncStatus();
  const ai = useAiAction();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const wide = useTwoPanes();
  const unsaved = useRef(false);
  const onUnsaved = useCallback((now: boolean) => {
    unsaved.current = now;
  }, []);
  const [aiFor, setAiFor] = useState<TaskRowData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pillarById = new Map((pillars.data ?? []).map((p) => [p.id, p]));

  /** Closes the task it was made for: another one may be open by the time a change is saved. */
  const close = () => setOpenId((now) => (now === openId ? null : now));

  /** Beside the list another row can be tapped while something typed isn't saved. */
  function open(id: string) {
    if (id !== openId) void closeIfAllowed(unsaved.current, () => setOpenId(id));
  }

  const linger = (id: string, on: boolean) =>
    setLingering((cur) => {
      const next = new Set(cur);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  async function setDone(task: Pick<Task, "id" | "title">, done: boolean) {
    setError(null);
    try {
      if (!done) {
        await queueChange(uncompleteTask, task);
        return;
      }
      linger(task.id, true);
      await queueChange(completeTask, task);
      toast("Done", { label: "Undo", onPress: () => void setDone(task, false) });
      setTimeout(() => linger(task.id, false), DONE_LINGER_MS);
    } catch {
      linger(task.id, false);
      setError(SAVE_FAILED);
    }
  }

  async function showWhy(task: TaskRowData) {
    if (!task.aiBadge) return;
    try {
      const reason = await ai.why(task.aiBadge.actionId);
      Alert.alert(
        "Why this task?",
        reason ?? "PLOS created this task from your conversation or check-in.",
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't load the reason. Try again.");
    }
  }

  function undoAi(task: TaskRowData) {
    if (!task.aiBadge) return;
    ai.undo.mutate(task.aiBadge.actionId, {
      onSuccess: () => toast(`Removed '${task.title}'`),
      onError: (err) =>
        setError(err instanceof ApiError ? err.message : "Couldn't undo it. Try again."),
    });
  }

  const groups =
    view === "DONE"
      ? [{ key: "DONE", label: null as string | null, items: rows }]
      : GROUP_ORDER.map((g) => ({
          key: g,
          label: DUE_GROUP_LABELS[g] as string | null,
          items: rows.filter((t) => dueGroup(t.dueDate, t.plannedFor, today) === g),
        })).filter((g) => g.items.length > 0);
  const filtered = Boolean(filters.pillarId || filters.source);
  const hasRows = query.data !== undefined || rows.length > 0;

  const list = (
    <>
      <View style={styles.header}>
        <AppText tone="inkMuted" style={styles.lead}>
          Everything on your list, by when it&apos;s due.
        </AppText>
        <Button label="New task" onPress={() => setCreating(true)} />
      </View>
      <ScrollTabs label="Task views" value={view} tabs={VIEWS} onChange={setView} />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityLabel="Filters"
        contentContainerStyle={styles.filters}
      >
        <FilterChip
          label="AI-created"
          selected={filters.source === "AI"}
          onPress={() =>
            setFilters((f) => ({ ...f, source: f.source === "AI" ? undefined : "AI" }))
          }
        />
        {(pillars.data ?? []).map((p) => (
          <FilterChip
            key={p.id}
            label={p.name}
            selected={filters.pillarId === p.id}
            onPress={() =>
              setFilters((f) => ({ ...f, pillarId: f.pillarId === p.id ? undefined : p.id }))
            }
          />
        ))}
      </ScrollView>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Card>
        <QueryRegion
          query={{ ...query, data: hasRows ? rows : undefined }}
          what="your tasks"
          isEmpty={(list) => list.length === 0}
          empty={
            <EmptyState
              title={EMPTY[view].title}
              explanation={filtered ? "Nothing matches these filters." : EMPTY[view].explanation}
              action={
                view === "DONE" ? undefined : (
                  <Button label="New task" variant="secondary" onPress={() => setCreating(true)} />
                )
              }
            />
          }
        >
          {() => (
            <View style={styles.groups}>
              {groups.map((g) => (
                <View key={g.key} accessibilityLabel={g.label ? `${g.label} tasks` : "Done tasks"}>
                  {g.label ? (
                    <AppText variant="eyebrow" strong tone="inkMuted" accessibilityRole="header">
                      {g.label.toUpperCase()}
                    </AppText>
                  ) : null}
                  {g.items.map((task, index) => (
                    <TaskRow
                      key={task.id}
                      task={task}
                      today={today}
                      first={index === 0}
                      selected={wide ? task.id === openId : undefined}
                      pillar={task.pillarId ? pillarById.get(task.pillarId) : undefined}
                      onToggle={(done) => void setDone(task, done)}
                      onOpen={() => open(task.id)}
                      onAiBadge={() => setAiFor(task)}
                    />
                  ))}
                </View>
              ))}
            </View>
          )}
        </QueryRegion>
        {query.hasNextPage ? (
          <Button
            label="Load more"
            variant="secondary"
            loading={query.isFetchingNextPage}
            disabled={!online}
            accessibilityHint={online ? undefined : "Needs a connection"}
            onPress={() => void query.fetchNextPage()}
          />
        ) : null}
      </Card>
    </>
  );

  return (
    <>
      <SplitView list={list}>
        <TaskDetailView
          taskId={openId}
          onClose={close}
          onComplete={(task) => {
            close();
            void setDone(task, true);
          }}
          onUnsaved={onUnsaved}
        />
      </SplitView>
      <NewTaskSheet
        open={creating}
        addToToday={view === "TODAY"}
        onClose={() => setCreating(false)}
      />
      <MenuSheet
        open={aiFor !== null}
        title={aiFor?.title ?? ""}
        onClose={() => setAiFor(null)}
        actions={
          aiFor
            ? [
                {
                  label: "Why this?",
                  onPress: () => void showWhy(aiFor),
                  disabledReason: online ? undefined : "Needs a connection",
                },
                {
                  label: "Undo",
                  destructive: true,
                  onPress: () => undoAi(aiFor),
                  disabledReason: online ? undefined : "Needs a connection",
                },
              ]
            : []
        }
      />
    </>
  );
}

const styles = StyleSheet.create({
  header: { gap: space[3] },
  lead: { flexShrink: 1 },
  filters: { gap: space[2] },
  groups: { gap: space[4] },
});
