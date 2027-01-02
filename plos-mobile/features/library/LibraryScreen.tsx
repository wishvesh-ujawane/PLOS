import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { EmptyState } from "~/components/ui/EmptyState";
import { Field } from "~/components/ui/Field";
import { Notice } from "~/components/ui/Notice";
import { ScrollTabs } from "~/components/ui/ScrollTabs";
import { useServerId } from "~/features/shared/use-server-id";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { SplitView, useTwoPanes } from "~/features/shell/SplitView";
import { useToday } from "~/features/shell/use-today";
import { closeIfAllowed } from "~/features/tasks/TaskSheets";
import { useSyncActions, useSyncStatus } from "~/lib/sync/provider";
import { space } from "~/lib/theme";
import { newNoteForm } from "./form";
import { useNoteList } from "./hooks";
import { NoteDetail } from "./NoteDetail";
import { NoteFormSheet } from "./NoteFormSheet";
import { NoteRow } from "./NoteRow";
import { createNote } from "./offline";
import type { LibraryView } from "./waiting";

const VIEWS: readonly { value: LibraryView; label: string }[] = [
  { value: "ALL", label: "All" },
  { value: "NOTE", label: "Notes" },
  { value: "DECISION", label: "Decisions" },
  { value: "RESOURCE", label: "Resources" },
];

/**
 * The Library (PRD FR-LIB-01..05, DESIGN §14.9a, §17.13): notes, decisions and
 * resources. Reading, adding, editing and deleting work offline.
 */
export function LibraryScreen() {
  const today = useToday();
  const { item } = useLocalSearchParams<{ item?: string }>();
  const [openId, setOpenId] = useState<string | null>(null);
  const openServerId = useServerId(openId);
  const [view, setView] = useState<LibraryView>("ALL");
  const [typed, setTyped] = useState("");
  const [creating, setCreating] = useState(false);
  const { query, rows, offlineSearch } = useNoteList(view, typed.trim());
  const { queueChange } = useSyncActions();
  const { online } = useSyncStatus();
  const wide = useTwoPanes();
  const unsaved = useRef(false);
  const onUnsaved = useCallback((now: boolean) => {
    unsaved.current = now;
  }, []);

  /** Another item can be chosen while something typed isn't saved. */
  const open = useCallback((id: string) => {
    void closeIfAllowed(unsaved.current, () => setOpenId(id));
  }, []);
  // A link names an item (`?item=`), also one the list doesn't show.
  useEffect(() => {
    if (item) open(item);
  }, [item, open]);
  const close = () => setOpenId((now) => (now === openId ? null : now));

  const filtered = typed.trim() !== "" || view !== "ALL";
  const list = (
    <>
      <View style={styles.header}>
        <AppText tone="inkMuted">Notes, decisions and things worth keeping.</AppText>
        <Button label="New item" onPress={() => setCreating(true)} />
      </View>
      <ScrollTabs label="Show" value={view} tabs={VIEWS} onChange={setView} />
      <Field
        label="Search the Library"
        value={typed}
        maxLength={100}
        autoCapitalize="none"
        returnKeyType="search"
        onChangeText={setTyped}
      />
      {offlineSearch ? (
        <Notice>
          Offline: searching what&apos;s saved on this phone. A long item you haven&apos;t opened is
          searched by its start.
        </Notice>
      ) : null}
      <Card>
        <QueryRegion
          query={{ ...query, data: rows }}
          what="your Library"
          isEmpty={(items) => items.length === 0}
          empty={
            filtered ? (
              <EmptyState title="Nothing found." />
            ) : (
              <EmptyState
                title="Your Library is empty."
                explanation="Keep a note, record a decision and why you made it, or save a link."
                action={
                  <Button label="New item" variant="secondary" onPress={() => setCreating(true)} />
                }
              />
            )
          }
        >
          {(items) => (
            <View accessibilityLabel="Library items">
              {items.map((note, index) => {
                const current = note.id === openId || note.id === openServerId;
                return (
                  <NoteRow
                    key={note.id}
                    note={note}
                    today={today}
                    first={index === 0}
                    selected={wide ? current : undefined}
                    onPress={() => {
                      if (!current) open(note.id);
                    }}
                  />
                );
              })}
            </View>
          )}
        </QueryRegion>
        {query.hasNextPage && !offlineSearch ? (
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
        <NoteDetail openId={openId} onClose={close} onUnsaved={onUnsaved} />
      </SplitView>
      {creating ? (
        <NoteFormSheet
          initial={newNoteForm()}
          save={(body) => queueChange(createNote, body)}
          onClose={() => setCreating(false)}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  header: { gap: space[3] },
});
