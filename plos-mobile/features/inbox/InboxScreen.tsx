import { formatRelativeDay, todayIst } from "@/lib/dates";
import { Clock, MoreHorizontal } from "lucide-react-native";
import { useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { EmptyState } from "~/components/ui/EmptyState";
import { IconButton } from "~/components/ui/IconButton";
import { ListRow } from "~/components/ui/ListRow";
import { MenuSheet, type MenuAction } from "~/components/ui/MenuSheet";
import { Notice } from "~/components/ui/Notice";
import { SegmentedControl } from "~/components/ui/SegmentedControl";
import { useToast } from "~/components/ui/Toast";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { ApiError } from "~/lib/api/client";
import { useSyncActions, useSyncStatus } from "~/lib/sync/provider";
import { size, space, useTheme } from "~/lib/theme";
import { CaptureSheet } from "./CaptureSheet";
import { useConvertInboxItem, useInboxList } from "./hooks";
import { deleteMessage, isLongNote, LABEL_LENGTH, rowTitle, startOf } from "./long-note";
import { NoteSheet } from "./NoteSheet";
import { deleteInboxItem, setInboxState } from "./offline";
import type { InboxView } from "./schemas";
import { convertBlocked, type InboxRow } from "./waiting";

const VIEWS = [
  { value: "NEW", label: "New" },
  { value: "PARKED", label: "Parked" },
] as const;

const SAVE_FAILED = "Couldn't save that on this phone. Try again.";

function confirmDelete(message: string): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      "Delete this item?",
      message,
      [
        { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
        { text: "Delete", style: "destructive", onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

/**
 * Inbox (PRD FR-INB-01..02, DESIGN §14.3): New and Parked. Capture, park and
 * delete work offline; turning an item into a task or project idea needs a
 * connection and an item the server already has. A long note opens from its row.
 */
export function InboxScreen() {
  const { colors } = useTheme();
  const [view, setView] = useState<InboxView>("NEW");
  const { query, rows } = useInboxList(view);
  const { queueChange } = useSyncActions();
  const { online } = useSyncStatus();
  const convert = useConvertInboxItem();
  const toast = useToast();
  const [capturing, setCapturing] = useState(false);
  const [menuFor, setMenuFor] = useState<InboxRow | null>(null);
  const [opened, setOpened] = useState<InboxRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const today = todayIst();
  // The row as it is now; the copy taken on opening once it has left the list (e.g. just sent).
  const note = opened ? (rows.find((row) => row.id === opened.id) ?? opened) : null;

  async function queued(run: () => Promise<unknown>, done: string): Promise<boolean> {
    setError(null);
    try {
      await run();
      toast(done);
      return true;
    } catch {
      setError(SAVE_FAILED);
      return false;
    }
  }

  const move = (row: InboxRow) =>
    queued(
      () =>
        queueChange(setInboxState, {
          id: row.id,
          content: row.content,
          state: view === "NEW" ? "PARKED" : "NEW",
        }),
      view === "NEW" ? "Parked" : "Moved back to New",
    );

  const remove = async (row: InboxRow) =>
    (await confirmDelete(deleteMessage(row))) &&
    queued(() => queueChange(deleteInboxItem, { id: row.id, content: row.content }), "Deleted");

  function turnInto(row: InboxRow, to: "TASK" | "PROJECT") {
    setError(null);
    convert.mutate(
      { id: row.id, content: row.content, to },
      {
        onSuccess: () => toast(to === "TASK" ? "Turned into a task" : "Turned into a project idea"),
        onError: (err) =>
          setError(err instanceof ApiError ? err.message : "Couldn't change it. Try again."),
      },
    );
  }

  function actionsFor(row: InboxRow): MenuAction[] {
    const blocked = convertBlocked(row, online);
    return [
      { label: "To task", onPress: () => turnInto(row, "TASK"), disabledReason: blocked },
      {
        label: "To project idea",
        onPress: () => turnInto(row, "PROJECT"),
        disabledReason: blocked,
      },
      {
        label: view === "NEW" ? "Park" : "Move back to New",
        onPress: () => void move(row),
      },
      { label: "Delete", destructive: true, onPress: () => void remove(row) },
    ];
  }

  /** Closes the opened note once what was asked for is done. */
  const closeAfter = (done: Promise<boolean>) =>
    void done.then((yes) => {
      if (yes) setOpened(null);
    });

  const hasRows = query.data !== undefined || rows.length > 0;
  return (
    <>
      <View style={styles.header}>
        <SegmentedControl label="Inbox list" value={view} options={VIEWS} onChange={setView} />
        <Button label="Capture" onPress={() => setCapturing(true)} />
      </View>
      {error && !note ? <Notice tone="danger">{error}</Notice> : null}
      <Card>
        <QueryRegion
          query={{ ...query, data: hasRows ? rows : undefined }}
          what="your inbox"
          isEmpty={(list) => list.length === 0}
          empty={
            <EmptyState
              title={view === "NEW" ? "Inbox zero." : "Nothing parked."}
              explanation={
                view === "NEW"
                  ? "Capture anything here, then sort it later."
                  : "Park ideas you want to keep but not act on yet."
              }
            />
          }
        >
          {(list) => (
            <View accessibilityLabel={view === "NEW" ? "New items" : "Parked items"}>
              {list.map((row, index) => {
                const title = rowTitle(row);
                return (
                  <ListRow
                    key={row.id}
                    first={index === 0}
                    title={title}
                    secondary={`Captured ${formatRelativeDay(todayIst(new Date(row.createdAt)), today).toLowerCase()}`}
                    accessibilityHint="Opens the whole note"
                    onPress={
                      isLongNote(row)
                        ? () => {
                            setError(null);
                            setOpened(row);
                          }
                        : undefined
                    }
                    trailing={
                      <View style={styles.trailing}>
                        {row.waiting ? (
                          <View accessible accessibilityLabel="Waiting to sync">
                            <Clock size={size.icon} color={colors.inkMuted} />
                          </View>
                        ) : null}
                        <IconButton
                          icon={MoreHorizontal}
                          label={`More for '${title.slice(0, 60)}'`}
                          disabled={convert.isPending && convert.variables?.id === row.id}
                          onPress={() => setMenuFor(row)}
                        />
                      </View>
                    }
                  />
                );
              })}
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
      <MenuSheet
        open={menuFor !== null}
        title={menuFor ? startOf(menuFor.content, LABEL_LENGTH) : ""}
        actions={menuFor ? actionsFor(menuFor) : []}
        onClose={() => setMenuFor(null)}
      />
      <NoteSheet
        note={note}
        view={view}
        error={error}
        onMove={(row) => closeAfter(move(row))}
        onDelete={(row) => closeAfter(remove(row))}
        onClose={() => {
          setOpened(null);
          setError(null);
        }}
      />
      <CaptureSheet open={capturing} onClose={() => setCapturing(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  header: { gap: space[3] },
  trailing: { flexDirection: "row", alignItems: "center", gap: space[1] },
});
