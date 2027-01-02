import { formatRelativeDay, todayIst } from "@/lib/dates";
import { useMemo } from "react";
import { FlatList, StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { ErrorState } from "~/components/ui/ErrorState";
import { Notice } from "~/components/ui/Notice";
import { Sheet } from "~/components/ui/Sheet";
import { Skeleton } from "~/components/ui/Skeleton";
import { ApiError } from "~/lib/api/client";
import { useSyncStatus } from "~/lib/sync/provider";
import { space } from "~/lib/theme";
import { useInboxItem } from "./hooks";
import { ItemFiles } from "./ItemFiles";
import { LONG_NOTE_REASON, noteChunks, noteText } from "./long-note";
import type { InboxView } from "./schemas";
import type { InboxRow } from "./waiting";

/** A long note opened from its row: all of its text, and what can be done with it. */
export function NoteSheet({
  note,
  view,
  error,
  onMove,
  onDelete,
  toLibraryBlocked,
  onToLibrary,
  onClose,
}: {
  note: InboxRow | null;
  view: InboxView;
  /** Why an action taken here didn't work. */
  error: string | null;
  /** Park it, or move it back to New. */
  onMove: (note: InboxRow) => void;
  onDelete: (note: InboxRow) => void;
  /** Why "To Library" is switched off. */
  toLibraryBlocked: string | undefined;
  onToLibrary: (note: InboxRow) => void;
  onClose: () => void;
}) {
  const captured = note
    ? `Captured ${formatRelativeDay(todayIst(new Date(note.createdAt)), todayIst()).toLowerCase()}`
    : "";
  // What already became something else can only be deleted (as in `ItemSheet`).
  const converted = note?.state === "CONVERTED";
  return (
    <Sheet
      open={note !== null}
      title={captured}
      onClose={onClose}
      scrolls={false}
      footer={
        note ? (
          <>
            {error ? <Notice tone="danger">{error}</Notice> : null}
            {converted ? null : (
              <AppText variant="small" tone="inkMuted">
                {LONG_NOTE_REASON}
                {toLibraryBlocked ? ` To Library: ${toLibraryBlocked.toLowerCase()}.` : ""}
              </AppText>
            )}
            <View style={styles.actions}>
              {converted ? null : (
                <>
                  <Button
                    label="To Library"
                    variant="secondary"
                    disabled={toLibraryBlocked !== undefined}
                    accessibilityHint={toLibraryBlocked}
                    onPress={() => onToLibrary(note)}
                  />
                  <Button
                    label={view === "NEW" ? "Park" : "Move back to New"}
                    variant="secondary"
                    onPress={() => onMove(note)}
                  />
                </>
              )}
              <Button
                label="Delete item"
                variant="destructive-ghost"
                onPress={() => onDelete(note)}
              />
            </View>
          </>
        ) : null
      }
    >
      {note ? <FullText note={note} /> : null}
    </Sheet>
  );
}

function FullText({ note }: { note: InboxRow }) {
  const { online } = useSyncStatus();
  const query = useInboxItem(note);
  const { text, missing } = noteText(note, query.data?.content, {
    online: online && query.fetchStatus !== "paused",
    failed: query.isError,
  });
  const chunks = useMemo(() => noteChunks(text), [text]);
  const reason =
    query.error instanceof ApiError ? query.error.message : "Something went wrong on this phone.";
  return (
    <FlatList
      data={chunks}
      keyExtractor={(_, index) => String(index)}
      renderItem={({ item }) => <AppText selectable>{item}</AppText>}
      // Clipped rows lose text selection on Android.
      removeClippedSubviews={false}
      contentContainerStyle={styles.text}
      ListHeaderComponent={
        (note.attachmentCount ?? 0) > 0 ? (
          <View style={styles.files}>
            <ItemFiles key={note.id} item={note} />
          </View>
        ) : undefined
      }
      ListFooterComponent={
        missing === null ? undefined : (
          <View style={styles.missing}>
            {missing === "offline" ? <Notice>The rest needs a connection.</Notice> : null}
            {missing === "loading" ? (
              <Skeleton label="Loading the rest of the note" rows={2} />
            ) : null}
            {missing === "failed" ? (
              <ErrorState
                message={`Couldn't load the rest of this note. ${reason} Nothing was lost.`}
                onRetry={() => void query.refetch()}
              />
            ) : null}
          </View>
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  text: { paddingHorizontal: space[4], paddingBottom: space[1] },
  missing: { marginTop: space[3] },
  files: { marginBottom: space[4] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
});
