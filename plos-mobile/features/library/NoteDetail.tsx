import { QUOTED_IN_CHAT } from "@/lib/chat";
import { NOTE_KIND_LABELS } from "@/lib/notes";
import { useQueryClient } from "@tanstack/react-query";
import { useIsFocused, useNavigation, usePreventRemove } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { ErrorState } from "~/components/ui/ErrorState";
import { Notice } from "~/components/ui/Notice";
import { Skeleton } from "~/components/ui/Skeleton";
import { useToast } from "~/components/ui/Toast";
import { ChooseFirst, EditClashes, sayDay } from "~/features/shared/ChangedElsewhere";
import { useEdits } from "~/features/shared/use-edits";
import { useSaving } from "~/features/shared/use-save-edit";
import { SplitDetail, useTwoPanes } from "~/features/shell/SplitView";
import { usePillarOptions } from "~/features/tasks/hooks";
import { closeIfAllowed, confirm } from "~/features/tasks/TaskSheets";
import { ApiError } from "~/lib/api/client";
import { useSyncActions, useSyncStatus } from "~/lib/sync/provider";
import { isTempId } from "~/lib/sync/temp-ids";
import { space } from "~/lib/theme";
import { checkNoteEdit, noteForm, type NoteFieldErrors } from "./form";
import { forgetNote, useNote } from "./hooks";
import { NoteFields } from "./NoteFields";
import { NoteReading } from "./NoteReading";
import { deleteNote, updateNote } from "./offline";
import { fileCountOf, hasAllText } from "./schemas";
import { copyToShow, replaces, type ShownNote } from "./waiting";

const SAVE_FAILED = "Couldn't save that on this phone. Try again.";

/**
 * The open Library item (DESIGN §8.30, §17.13): read it, or edit it in place.
 * A sheet on a phone, beside the list on a tablet. Editing works offline.
 */
export function NoteDetail({
  openId,
  onClose,
  onUnsaved,
}: {
  openId: string | null;
  onClose: () => void;
  /** Whether something typed isn't saved, so opening another item can ask first. */
  onUnsaved: (unsaved: boolean) => void;
}) {
  const { query, note: current } = useNote(openId);
  const { online } = useSyncStatus();
  const { queueChange } = useSyncActions();
  const client = useQueryClient();
  const toast = useToast();
  const pillars = usePillarOptions();
  const saving = useSaving(openId);
  const [editing, setEditing] = useState(false);
  const [errors, setErrors] = useState<NoteFieldErrors>({});
  const [failed, setFailed] = useState(false);

  // The last whole copy seen of the open item, kept for `copyToShow`.
  const [last, setLast] = useState<{ openId: string; note: ShownNote } | null>(null);
  const held = last && last.openId === openId ? last.note : null;
  if (openId && current && replaces(current, held) && held !== current) {
    setLast({ openId, note: current });
  }
  const gone = query.error instanceof ApiError && query.error.status === 404;
  const beingSent = isTempId(openId) && !query.isSuccess;
  const note = copyToShow(current, held, { editing, beingSent, gone });

  const edits = useEdits(noteForm(note), openId);
  if (edits.reopened) {
    setEditing(false);
    setErrors({});
    setFailed(false);
  }
  const unsaved = editing && edits.changed.length > 0;
  const asking = edits.changedElsewhere.length > 0;
  useEffect(() => onUnsaved(unsaved), [onUnsaved, unsaved]);

  // The app bar's Back and anything else that would leave the screen ask first.
  const navigation = useNavigation();
  usePreventRemove(unsaved, ({ data }) => {
    void closeIfAllowed(true, () => navigation.dispatch(data.action));
  });

  // A sheet would stay over a screen opened from it, such as a related item's.
  const focused = useIsFocused();
  const wide = useTwoPanes();

  function stopEditing() {
    edits.changed.forEach(edits.drop);
    setEditing(false);
    setErrors({});
    setFailed(false);
  }

  function save(of: ShownNote) {
    if (edits.changed.length === 0) return stopEditing();
    const checked = checkNoteEdit(edits.form, edits.changed, of);
    if (!checked.ok) return setErrors(checked.fields);
    setErrors({});
    setFailed(false);
    const { title, patch } = checked;
    saving.run(() => queueChange(updateNote, { id: of.id, title, patch, from: of }), {
      saved: () => {
        stopEditing();
        toast("Saved");
      },
      failed: () => setFailed(true),
    });
  }

  async function remove(of: ShownNote) {
    const yes = await confirm(
      `Delete '${of.title}'?`,
      fileCountOf(of) > 0
        ? `Its files are deleted too. This can't be undone. ${QUOTED_IN_CHAT}`
        : `This can't be undone. ${QUOTED_IN_CHAT}`,
      "Delete",
    );
    if (!yes) return;
    setFailed(false);
    try {
      await queueChange(deleteNote, { id: of.id, title: of.title });
      toast("Deleted");
      onClose();
      forgetNote(client, of.id);
    } catch {
      setFailed(true);
    }
  }

  const loading = online && query.fetchStatus !== "paused" && !query.isError;
  return (
    <SplitDetail
      itemId={wide || focused ? openId : null}
      title={note?.title ?? "Library item"}
      nothing={{ title: "No item selected.", explanation: "Pick one to read it here." }}
      onClose={() => void closeIfAllowed(unsaved, onClose)}
      footer={
        !note ? null : editing ? (
          <>
            <ChooseFirst edits={edits} />
            <View style={styles.actions}>
              <Button
                label="Save"
                loading={saving.pending}
                disabled={asking}
                onPress={() => save(note)}
              />
              <Button
                label="Cancel"
                variant="secondary"
                onPress={() => void closeIfAllowed(unsaved, stopEditing)}
              />
            </View>
          </>
        ) : (
          <>
            {hasAllText(note) ? null : (
              <AppText variant="small" tone="inkMuted">
                {loading
                  ? "Loading the whole text before it can be edited…"
                  : "Editing needs the whole text, which needs a connection."}
              </AppText>
            )}
            <View style={styles.actions}>
              <Button
                label="Edit"
                variant="secondary"
                disabled={!hasAllText(note)}
                onPress={() => setEditing(true)}
              />
              <Button
                label="Delete"
                variant="destructive-ghost"
                onPress={() => void remove(note)}
              />
            </View>
          </>
        )
      }
    >
      {failed ? <Notice tone="danger">{SAVE_FAILED}</Notice> : null}
      {note && editing ? (
        <View style={styles.form}>
          <EditClashes
            edits={edits}
            about={note.title}
            words={{
              kind: ["type", (kind) => NOTE_KIND_LABELS[kind]],
              title: "title",
              body: "text",
              url: "link",
              pillarId: ["pillar", (id) => pillars.data?.find((p) => p.id === id)?.name ?? ""],
              options: "other options",
              reasoning: "reasoning",
              expected: "expected outcome",
              reviewOn: ["review date", sayDay],
              useWithAi: ["AI setting", (on) => (on ? "allowed" : "not allowed")],
            }}
          />
          <NoteFields form={edits.form} errors={errors} onChange={edits.patch} />
        </View>
      ) : note ? (
        <NoteReading key={note.id} note={note} query={query} />
      ) : gone || query.isSuccess ? (
        <Notice tone="danger">This item doesn&apos;t exist or was deleted.</Notice>
      ) : !online || query.fetchStatus === "paused" ? (
        <Notice>Connect once to load this item.</Notice>
      ) : query.isError ? (
        <ErrorState
          message="Couldn't load this item. Your data is safe."
          onRetry={() => void query.refetch()}
        />
      ) : (
        <Skeleton label="Loading the item" rows={4} />
      )}
    </SplitDetail>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[4] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
});
