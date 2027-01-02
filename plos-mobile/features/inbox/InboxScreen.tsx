import { formatRelativeDay, todayIst } from "@/lib/dates";
import { useLocalSearchParams } from "expo-router";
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
import { ToLibrarySheet } from "~/features/library/ToLibrarySheet";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { ApiError } from "~/lib/api/client";
import { useSyncActions, useSyncStatus, useWaitingChanges } from "~/lib/sync/provider";
import { size, space, useTheme } from "~/lib/theme";
import { CaptureSheet } from "./CaptureSheet";
import { fileCountText } from "./files";
import { useConvertInboxItem, useInboxItem, useInboxList } from "./hooks";
import { ItemSheet, LinkedStatus } from "./ItemSheet";
import { linkedItem } from "./linked";
import { deleteMessage, isLongNote, LABEL_LENGTH, rowTitle, startOf } from "./long-note";
import { NoteSheet } from "./NoteSheet";
import { deleteInboxItem, setInboxState } from "./offline";
import type { InboxView } from "./schemas";
import { convertBlocked, toLibraryBlocked, type InboxRow } from "./waiting";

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
 * connection and an item the server already has. A long note and an item with files
 * open from their rows, and any item opens from a link to it.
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
  const [toLibrary, setToLibrary] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const today = todayIst();
  // A link can name an item (`?item=`): it's opened once, when it has been read.
  const { item } = useLocalSearchParams<{ item?: string }>();
  const [linkedId, setLinkedId] = useState<string | null>(null);
  const [seenLink, setSeenLink] = useState<string | undefined>();
  if (item !== seenLink) {
    setSeenLink(item);
    setLinkedId(item ?? null);
  }
  const waiting = useWaitingChanges();
  const byId = useInboxItem({
    id: linkedId ?? "",
    truncated: linkedId !== null && !rows.some((row) => row.id === linkedId),
  });
  const linked =
    linkedId === null
      ? null
      : linkedItem(linkedId, view, rows, byId.data, waiting, {
          online,
          status: byId.error instanceof ApiError ? byId.error.status : byId.isError ? 0 : null,
        });
  if (linked?.status === "ready") {
    setLinkedId(null);
    setView(linked.view);
    setOpened(linked.row);
  }
  // The row as it is now; the copy taken on opening once it has left the list (e.g. just sent).
  const note = opened ? (rows.find((row) => row.id === opened.id) ?? opened) : null;
  const long = note !== null && isLongNote(note);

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
        onSuccess: () => {
          setOpened((current) => (current?.id === row.id ? null : current));
          toast(to === "TASK" ? "Turned into a task" : "Turned into a project idea");
        },
        onError: (err) =>
          setError(err instanceof ApiError ? err.message : "Couldn't change it. Try again."),
      },
    );
  }

  /** The form opens over the list; the item's own sheet closes first. */
  const openToLibrary = (row: InboxRow) => {
    setOpened(null);
    setError(null);
    setToLibrary(row.id);
  };

  function actionsFor(
    row: InboxRow,
    after: (done: Promise<boolean>) => void = (done) => void done,
  ): MenuAction[] {
    const blocked = convertBlocked(row, online);
    return [
      { label: "To task", onPress: () => turnInto(row, "TASK"), disabledReason: blocked },
      {
        label: "To project idea",
        onPress: () => turnInto(row, "PROJECT"),
        disabledReason: blocked,
      },
      {
        label: "To Library",
        onPress: () => openToLibrary(row),
        disabledReason: toLibraryBlocked(row, online),
      },
      {
        label: view === "NEW" ? "Park" : "Move back to New",
        onPress: () => after(move(row)),
      },
      { label: "Delete", destructive: true, onPress: () => after(remove(row)) },
    ];
  }

  /** Closes the opened note once what was asked for is done. */
  const closeAfter = (done: Promise<boolean>) =>
    void done.then((yes) => {
      if (yes) setOpened(null);
    });

  const closeOpened = () => {
    setOpened(null);
    setError(null);
  };

  const hasRows = query.data !== undefined || rows.length > 0;
  return (
    <>
      <View style={styles.header}>
        <SegmentedControl label="Inbox list" value={view} options={VIEWS} onChange={setView} />
        <Button label="Capture" onPress={() => setCapturing(true)} />
      </View>
      {error && !note ? <Notice tone="danger">{error}</Notice> : null}
      {linked && linked.status !== "ready" ? (
        <LinkedStatus status={linked.status} onRetry={() => void byId.refetch()} />
      ) : null}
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
                const count = row.attachmentCount ?? 0;
                const captured = `Captured ${formatRelativeDay(todayIst(new Date(row.createdAt)), today).toLowerCase()}`;
                return (
                  <ListRow
                    key={row.id}
                    first={index === 0}
                    title={title}
                    secondary={count > 0 ? `${captured} · ${fileCountText(count)}` : captured}
                    accessibilityHint={
                      count > 0 ? "Opens the item and its files" : "Opens the whole note"
                    }
                    onPress={
                      isLongNote(row) || count > 0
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
        note={long ? note : null}
        view={view}
        error={error}
        onMove={(row) => closeAfter(move(row))}
        onDelete={(row) => closeAfter(remove(row))}
        toLibraryBlocked={note ? toLibraryBlocked(note, online) : undefined}
        onToLibrary={openToLibrary}
        onClose={closeOpened}
      />
      <ItemSheet
        item={long ? null : note}
        actions={
          note && !long && !(convert.isPending && convert.variables?.id === note.id)
            ? actionsFor(note, closeAfter).filter(
                // An item that already became something else can only be deleted.
                (action) => note.state !== "CONVERTED" || action.destructive,
              )
            : []
        }
        error={error}
        onClose={closeOpened}
      />
      <CaptureSheet open={capturing} onClose={() => setCapturing(false)} />
      {toLibrary ? (
        <ToLibrarySheet key={toLibrary} id={toLibrary} onClose={() => setToLibrary(null)} />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  header: { gap: space[3] },
  trailing: { flexDirection: "row", alignItems: "center", gap: space[1] },
});
