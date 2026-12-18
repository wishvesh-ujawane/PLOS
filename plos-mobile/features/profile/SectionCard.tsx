import { formatDay, formatTime, todayIst } from "@/lib/dates";
import { History } from "lucide-react-native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { Field } from "~/components/ui/Field";
import { IconButton } from "~/components/ui/IconButton";
import { ListRow } from "~/components/ui/ListRow";
import { Notice } from "~/components/ui/Notice";
import { Sheet } from "~/components/ui/Sheet";
import { useToast } from "~/components/ui/Toast";
import { errorText, useOnline } from "~/features/settings/hooks";
import { openLink } from "~/features/shell/links";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { ApiError } from "~/lib/api/client";
import { space } from "~/lib/theme";
import { useProfileChanges, useRevisions } from "./hooks";
import type { ProfileSection, Revision } from "./schemas";

const STALE = "This changed somewhere else. Load the latest to see it.";
const AUTHOR: Record<Revision["author"], string> = {
  RULES: "From your data",
  AI: "Updated by AI",
  OWNER: "Edited by you",
};

/**
 * One About me section (DESIGN §14.2b): facts from the data, the summary and
 * "My notes". Saves carry the version they started from (API §7.3).
 */
export function SectionCard({ section }: { section: ProfileSection }) {
  const { online, hint } = useOnline();
  const { saveSection, reload } = useProfileChanges();
  const toast = useToast();
  const [notes, setNotes] = useState(section.ownerNotes ?? "");
  const [summary, setSummary] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [seenVersion, setSeenVersion] = useState(section.version);
  // A new version (a save, a restore, an AI update) refreshes the fields.
  if (section.version !== seenVersion) {
    setSeenVersion(section.version);
    setNotes(section.ownerNotes ?? "");
    setSummary(null);
    setError(null);
  }
  const [history, setHistory] = useState(false);
  const today = todayIst();

  function save(body: { summary?: string | null; ownerNotes?: string | null }, done: string) {
    setError(null);
    saveSection.mutate(
      { id: section.id, ...body, expectedVersion: section.version },
      {
        onSuccess: () => {
          setSummary(null);
          toast(done);
        },
        onError: (e) => setError(e instanceof ApiError && e.status === 409 ? STALE : errorText(e)),
      },
    );
  }

  const author =
    section.summaryAuthor === "AI"
      ? "Updated by AI"
      : section.summaryAuthor === "OWNER"
        ? "Edited by you"
        : null;
  return (
    <Card>
      <View style={styles.header}>
        <AppText variant="heading" strong accessibilityRole="header" style={styles.grow}>
          {section.title}
        </AppText>
        <IconButton
          icon={History}
          label={`History of '${section.title}'`}
          onPress={() => setHistory(true)}
        />
      </View>
      <AppText variant="eyebrow" tone="inkMuted">
        FROM YOUR DATA
      </AppText>
      {section.facts.length === 0 ? (
        <AppText variant="small" tone="inkMuted">
          Nothing recorded here yet.
        </AppText>
      ) : (
        <View accessibilityLabel={`Facts: ${section.title}`}>
          {section.facts.map((f, i) =>
            f.link ? (
              <Button
                key={`${f.code}-${i}`}
                label={f.text}
                variant="ghost"
                onPress={() => void openLink(f.link ?? "")}
              />
            ) : (
              <AppText key={`${f.code}-${i}`}>{`• ${f.text}`}</AppText>
            ),
          )}
        </View>
      )}
      <AppText variant="eyebrow" tone="inkMuted">
        SUMMARY
      </AppText>
      {summary !== null ? (
        <>
          <Field
            label={`Summary of ${section.title}`}
            value={summary}
            multiline
            maxLength={10_000}
            onChangeText={setSummary}
          />
          <View style={styles.actions}>
            <Button
              label="Save summary"
              disabled={!online}
              accessibilityHint={hint}
              loading={saveSection.isPending}
              onPress={() => save({ summary: summary.trim() || null }, "Summary saved")}
            />
            <Button label="Cancel" variant="ghost" onPress={() => setSummary(null)} />
          </View>
        </>
      ) : (
        <>
          <AppText tone={section.summary ? "ink" : "inkMuted"}>
            {section.summary ??
              "PLOS writes this from your data each night. You can write your own now."}
          </AppText>
          {author && section.summaryUpdatedAt ? (
            <AppText variant="small" tone="inkMuted">
              {`${author} · ${formatDay(todayIst(new Date(section.summaryUpdatedAt)), { today })} ${formatTime(new Date(section.summaryUpdatedAt))}`}
            </AppText>
          ) : null}
          <Button
            label="Edit summary"
            variant="ghost"
            disabled={!online}
            accessibilityHint={hint}
            onPress={() => setSummary(section.summary ?? "")}
          />
        </>
      )}
      <Field
        label="My notes (optional)"
        hint="Only you write this. PLOS treats it as true and never removes it."
        value={notes}
        multiline
        maxLength={10_000}
        onChangeText={setNotes}
      />
      {error ? (
        <Notice
          tone="danger"
          action={
            error === STALE ? (
              <Button label="Load the latest" variant="ghost" onPress={() => void reload()} />
            ) : null
          }
        >
          {error}
        </Notice>
      ) : null}
      {notes !== (section.ownerNotes ?? "") ? (
        <Button
          label="Save notes"
          disabled={!online}
          accessibilityHint={hint}
          loading={saveSection.isPending}
          onPress={() => save({ ownerNotes: notes.trim() || null }, "Notes saved")}
        />
      ) : null}
      {history ? <HistorySheet section={section} onClose={() => setHistory(false)} /> : null}
    </Card>
  );
}

function HistorySheet({ section, onClose }: { section: ProfileSection; onClose: () => void }) {
  const revisions = useRevisions(section.id);
  const { online, hint } = useOnline();
  const { restore } = useProfileChanges();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const today = todayIst();
  return (
    <Sheet open title={`History: ${section.title}`} onClose={onClose}>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <QueryRegion
        query={revisions}
        what="the history"
        isEmpty={(l) => l.length === 0}
        empty={<AppText tone="inkMuted">No earlier versions.</AppText>}
      >
        {(list) =>
          list.map((r, index) => (
            <ListRow
              key={r.id}
              first={index === 0}
              title={`Version ${r.version} · ${AUTHOR[r.author]}`}
              secondary={[
                `${formatDay(todayIst(new Date(r.createdAt)), { today })} ${formatTime(new Date(r.createdAt))}`,
                r.reason,
              ]
                .filter(Boolean)
                .join(" · ")}
              trailing={
                r.version === section.version ? (
                  <AppText variant="small" tone="inkMuted">
                    Current
                  </AppText>
                ) : (
                  <Button
                    label="Restore"
                    variant="ghost"
                    disabled={!online}
                    accessibilityHint={hint}
                    loading={restore.isPending && restore.variables?.revisionId === r.id}
                    onPress={() => {
                      setError(null);
                      restore.mutate(
                        { sectionId: section.id, revisionId: r.id },
                        {
                          onSuccess: () => {
                            toast("Restored");
                            onClose();
                          },
                          onError: (e) => setError(errorText(e)),
                        },
                      );
                    }}
                  />
                )
              }
            />
          ))
        }
      </QueryRegion>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: space[2] },
  grow: { flex: 1 },
  actions: { flexDirection: "row", gap: space[2] },
});
