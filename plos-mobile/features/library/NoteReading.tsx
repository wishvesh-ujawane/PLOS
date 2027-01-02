import { DECISION_FIELDS } from "@/features/library/note-form";
import { formatDay, todayIst } from "@/lib/dates";
import { siteName } from "@/lib/links";
import { NOTE_KIND_LABELS, pastReviews } from "@/lib/notes";
import * as Linking from "expo-linking";
import { ExternalLink } from "lucide-react-native";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { PillarChip, StatusChip } from "~/components/ui/Chip";
import { ErrorState } from "~/components/ui/ErrorState";
import { Notice } from "~/components/ui/Notice";
import { Skeleton } from "~/components/ui/Skeleton";
import { useToast } from "~/components/ui/Toast";
import { Files } from "~/features/inbox/ItemFiles";
import { RelatedItems } from "~/features/links/RelatedItems";
import { useToday } from "~/features/shell/use-today";
import { usePillarOptions } from "~/features/tasks/hooks";
import { useSyncStatus } from "~/lib/sync/provider";
import { pillarColour, size, space, useTheme } from "~/lib/theme";
import type { useNote } from "./hooks";
import { NoteBody } from "./NoteBody";
import { fileCountOf, hasAllText, reviewIsDue } from "./schemas";
import type { ShownNote } from "./waiting";

type NoteQuery = ReturnType<typeof useNote>["query"];

/** A Library item as a page to read (DESIGN §14.9a, §17.13). */
export function NoteReading({ note, query }: { note: ShownNote; query: NoteQuery }) {
  const { colors } = useTheme();
  const today = useToday();
  const pillars = usePillarOptions();
  const pillar = pillars.data?.find((p) => p.id === note.pillarId);
  const decision = note.kind === "DECISION";

  return (
    <View style={styles.page}>
      <View style={styles.meta}>
        <StatusChip label={NOTE_KIND_LABELS[note.kind]} />
        {pillar ? (
          <PillarChip name={pillar.name} colour={pillarColour(colors, pillar.key)} />
        ) : null}
        <AppText variant="small" tone="inkMuted">
          Changed {formatDay(todayIst(new Date(note.updatedAt)), { today })}
        </AppText>
        {reviewIsDue(note, today) ? <StatusChip label="Review due" tone="attention" /> : null}
      </View>
      {note.waiting ? <Notice>Changes to this item are waiting to sync.</Notice> : null}
      {note.useWithAi ? null : (
        <Notice>
          Don&apos;t use with AI is on: PLOS leaves this out when it answers from your Library.
        </Notice>
      )}
      {note.url ? <NoteLink url={note.url} /> : null}
      <NoteText note={note} query={query} />
      {decision
        ? DECISION_FIELDS.map(([key, label]) =>
            note[key] ? (
              <Section key={key} title={label}>
                <AppText selectable>{note[key]}</AppText>
              </Section>
            ) : null,
          )
        : null}
      {decision && note.reviewOn ? (
        <Section title="Review on">
          <AppText>{formatDay(note.reviewOn, { today })}</AppText>
        </Section>
      ) : null}
      {decision ? <PastReviews outcome={note.outcome ?? null} today={today} /> : null}
      {fileCountOf(note) > 0 ? <Files files={note.attachments} query={query} /> : null}
      <View style={[styles.related, { borderTopColor: colors.line }]}>
        <RelatedItems type="note" id={note.id} />
      </View>
    </View>
  );
}

/** The text by its format, or its start while only that is on the phone. */
function NoteText({ note, query }: { note: ShownNote; query: NoteQuery }) {
  const { online } = useSyncStatus();
  const decision = note.kind === "DECISION";
  const title = decision ? "What you decided" : undefined;

  if (hasAllText(note)) {
    if (note.body) {
      return (
        <Section title={title}>
          <NoteBody key={note.updatedAt} text={note.body} />
        </Section>
      );
    }
    return decision || note.url ? null : <AppText tone="inkMuted">No text yet.</AppText>;
  }
  return (
    <Section title={title}>
      {note.body ? <AppText selectable>{`${note.body}…`}</AppText> : null}
      {!online || query.fetchStatus === "paused" ? (
        <Notice>The rest needs a connection.</Notice>
      ) : query.isError ? (
        <ErrorState
          message="Couldn't load the rest of this item. Nothing was lost."
          onRetry={() => void query.refetch()}
        />
      ) : (
        <Skeleton label="Loading the rest of the text" rows={2} />
      )}
    </Section>
  );
}

/** What happened at each review, newest first; a decision is reviewed on the web. */
function PastReviews({ outcome, today }: { outcome: string | null; today: string }) {
  const reviews = pastReviews(outcome);
  if (reviews.length === 0) return null;
  return (
    <Section title="Past reviews">
      {reviews.map((review, index) => (
        <View key={reviews.length - index} style={styles.review}>
          {review.on ? (
            <AppText variant="small" strong>
              {`${formatDay(review.on, { today })} · Same again: ${review.sameAgain}`}
            </AppText>
          ) : null}
          <AppText selectable>{review.text}</AppText>
        </View>
      ))}
    </Section>
  );
}

/** A saved link. Only http and https are opened (B-03). */
function NoteLink({ url }: { url: string }) {
  const { colors } = useTheme();
  const toast = useToast();
  if (siteName(url) === null) return <AppText selectable>{url}</AppText>;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={url}
      accessibilityHint="Opens in your browser"
      style={styles.link}
      onPress={() => void Linking.openURL(url).catch(() => toast("Couldn't open that link."))}
    >
      <ExternalLink size={size.icon} color={colors.accent} />
      <AppText tone="accent" style={styles.address}>
        {url}
      </AppText>
    </Pressable>
  );
}

function Section({ title, children }: { title: string | undefined; children: ReactNode }) {
  return (
    <View style={styles.section}>
      {title ? (
        <AppText variant="small" strong tone="inkMuted" accessibilityRole="header">
          {title}
        </AppText>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: space[4] },
  meta: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space[2] },
  section: { gap: space[1] },
  review: { paddingBottom: space[2] },
  link: { flexDirection: "row", alignItems: "center", gap: space[2], minHeight: size.touch },
  address: { flex: 1, textDecorationLine: "underline" },
  related: { borderTopWidth: size.border, paddingTop: space[4] },
});
