import { addDays, formatDay, todayIst } from "@/lib/dates";
import { useLocalSearchParams } from "expo-router";
import { ArrowDown, ArrowUp, Plus, Trash2, Type } from "lucide-react-native";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { DayNavigator, ScaleChoice } from "~/components/ui/DayNavigator";
import { Field } from "~/components/ui/Field";
import { IconButton } from "~/components/ui/IconButton";
import { MenuSheet } from "~/components/ui/MenuSheet";
import { Notice } from "~/components/ui/Notice";
import { RoundCheck } from "~/components/ui/RoundCheck";
import { Skeleton } from "~/components/ui/Skeleton";
import { radius, size, space, text, useTheme } from "~/lib/theme";
import { fromBlocks, toBlocks, type Block, type EditableKind } from "./blocks";
import { sameContent } from "./base";
import {
  useBaseVersion,
  useDailyEntry,
  useEntries,
  useJournalDoc,
  useQueuedAutosave,
} from "./hooks";
import { dayFromLink } from "./link";
import { saveDailyEntry, saveJournal } from "./offline";
import type { DailyEntry, DailyEntryFields, JournalDoc } from "./schemas";

const RECENT_DAYS = 14;
const SAVE_FAILED =
  "Couldn't save on this phone. Your text is still here; keep typing to try again.";

/** Journal (PRD FR-JRN-01..03, DESIGN §14.4, §17.3). Both cards autosave, also offline. */
export function JournalScreen() {
  const today = todayIst();
  // A link can open a day (`?item=`), also while the journal is already open.
  const { item } = useLocalSearchParams<{ item?: string }>();
  const [date, setDate] = useState(() => dayFromLink(item, today) ?? today);
  const [linked, setLinked] = useState(item);
  if (item !== linked) {
    setLinked(item);
    const day = dayFromLink(item, today);
    if (day) setDate(day);
  }
  const entry = useDailyEntry(date);
  const doc = useJournalDoc(date);
  const recent = useEntries(addDays(today, -(RECENT_DAYS - 1)), today);

  return (
    <>
      <DayNavigator date={date} today={today} max={today} onChange={setDate} />
      <Card>
        <AppText variant="heading" strong accessibilityRole="header">
          Daily entry
        </AppText>
        {!entry.entry && entry.query.isPending && entry.query.fetchStatus === "fetching" ? (
          <Skeleton label="Loading the day" rows={3} />
        ) : !entry.entry && entry.query.isError ? (
          <Notice tone="danger">
            Couldn&apos;t load this day. Nothing was lost. Try again later.
          </Notice>
        ) : (
          <>
            {!entry.entry && entry.query.isPending ? (
              <Notice>
                This day hasn&apos;t been loaded on this phone yet. Only what you enter is saved.
              </Notice>
            ) : null}
            <DailyEntryCard
              key={`entry-${date}`}
              date={date}
              entry={entry.entry}
              waiting={entry.waiting}
              basedOn={entry.basedOn}
              serverVersion={entry.query.data?.updatedAt ?? null}
            />
          </>
        )}
      </Card>
      <Card>
        <AppText variant="heading" strong accessibilityRole="header">
          Journal
        </AppText>
        {doc.query.isPending && doc.query.fetchStatus === "fetching" && !doc.journal ? (
          <Skeleton label="Loading the journal" rows={3} />
        ) : doc.query.isPending && doc.query.fetchStatus === "paused" && !doc.journal ? (
          <Notice>Connect once to load this day&apos;s journal.</Notice>
        ) : doc.query.isError && !doc.journal ? (
          <Notice tone="danger">
            Couldn&apos;t load the journal for this day. Try again later.
          </Notice>
        ) : (
          <JournalCard
            key={`doc-${date}`}
            date={date}
            journal={doc.journal}
            waiting={doc.waiting}
            basedOn={doc.basedOn}
            serverVersion={doc.query.data?.updatedAt ?? null}
          />
        )}
      </Card>
      <Card>
        <AppText variant="heading" strong accessibilityRole="header">
          Recent days
        </AppText>
        {(recent.data ?? []).length === 0 ? (
          <AppText tone="inkMuted">Nothing written in the last two weeks.</AppText>
        ) : (
          [...(recent.data ?? [])].reverse().map((e) => (
            <Pressable
              key={e.date}
              accessibilityRole="button"
              style={styles.recent}
              onPress={() => setDate(e.date)}
            >
              <AppText strong>{formatDay(e.date, { weekday: true, today })}</AppText>
              <AppText variant="small" tone="inkMuted" numberOfLines={1}>
                {[
                  e.oneThing ? `One Thing: ${e.oneThing}${e.oneThingDone ? " (done)" : ""}` : null,
                  e.did,
                ]
                  .filter(Boolean)
                  .join(" · ") || "Mood and energy only"}
              </AppText>
            </Pressable>
          ))
        )}
      </Card>
    </>
  );
}

interface EntryForm {
  oneThing: string;
  oneThingDone: boolean;
  did: string;
  offTrack: string;
  mood: number | null;
  energy: number | null;
}

const formOf = (entry: DailyEntry | null): EntryForm => ({
  oneThing: entry?.oneThing ?? "",
  oneThingDone: entry?.oneThingDone ?? false,
  did: entry?.did ?? "",
  offTrack: entry?.offTrack ?? "",
  mood: entry?.mood ?? null,
  energy: entry?.energy ?? null,
});

function DailyEntryCard({
  date,
  entry,
  waiting,
  basedOn,
  serverVersion,
}: {
  date: string;
  entry: DailyEntry | null;
  waiting: boolean;
  basedOn: string | null;
  serverVersion: string | null;
}) {
  const [failed, setFailed] = useState(false);
  const [form, setForm] = useState<EntryForm>(() => formOf(entry));
  /** Only what was changed here is sent, so a blank or older form can't clear the rest. */
  const [touched, setTouched] = useState<DailyEntryFields>({});
  const onFailed = useCallback(() => setFailed(true), []);
  const save = useQueuedAutosave(saveDailyEntry, onFailed);
  const base = useBaseVersion({
    server: serverVersion,
    waiting,
    basedOn,
    pending: save.pending,
    same: () => sameContent(form, formOf(entry)),
    adopt: () => {
      setForm(formOf(entry));
      setTouched({});
    },
  });

  const change = (patch: Partial<EntryForm>) => {
    setForm({ ...form, ...patch });
    setFailed(false);
    const fields: DailyEntryFields = { ...touched, ...patch };
    setTouched(fields);
    save.schedule({ date, fields, expectedUpdatedAt: base() });
  };

  return (
    <View style={styles.form}>
      {failed ? <Notice tone="danger">{SAVE_FAILED}</Notice> : null}
      <View style={styles.oneThing}>
        <View style={styles.grow}>
          <Field
            label="One Thing"
            hint="The single must-do for the day."
            value={form.oneThing}
            maxLength={500}
            onChangeText={(oneThing) => change({ oneThing })}
          />
        </View>
        <RoundCheck
          checked={form.oneThingDone}
          label="One Thing done"
          onChange={(oneThingDone) => change({ oneThingDone })}
        />
      </View>
      <Field
        label="What I did (optional)"
        value={form.did}
        multiline
        maxLength={10_000}
        onChangeText={(did) => change({ did })}
      />
      <Field
        label="What pulled me off track (optional)"
        value={form.offTrack}
        multiline
        maxLength={10_000}
        onChangeText={(offTrack) => change({ offTrack })}
      />
      <ScaleChoice label="Mood" value={form.mood} onChange={(mood) => change({ mood })} />
      <ScaleChoice label="Energy" value={form.energy} onChange={(energy) => change({ energy })} />
    </View>
  );
}

/** A numbered item's number: its place in the run of numbered items it belongs to. */
function listNumber(blocks: readonly Block[], index: number): number {
  let n = 1;
  for (let i = index - 1; i >= 0 && blocks[i]?.kind === "numbered"; i--) n++;
  return n;
}

/** Keys for blocks on screen; they only need to be unique while the app runs. */
let blockCount = 0;
const nextKey = () => `b${++blockCount}`;

const KIND_LABELS: Record<EditableKind, string> = {
  paragraph: "Paragraph",
  heading2: "Heading",
  heading3: "Small heading",
  bullet: "Bulleted item",
  numbered: "Numbered item",
};

function JournalCard({
  date,
  journal,
  waiting,
  basedOn,
  serverVersion,
}: {
  date: string;
  journal: JournalDoc | null;
  waiting: boolean;
  basedOn: string | null;
  serverVersion: string | null;
}) {
  const { colors } = useTheme();
  const [blocks, setBlocks] = useState<Block[]>(() =>
    toBlocks(journal?.contentJson ?? null, nextKey),
  );
  const [failed, setFailed] = useState(false);
  const [kindFor, setKindFor] = useState<string | null>(null);
  const onFailed = useCallback(() => setFailed(true), []);
  const save = useQueuedAutosave(saveJournal, onFailed);
  const saved = journal?.contentJson ?? null;
  const base = useBaseVersion({
    server: serverVersion,
    waiting,
    basedOn,
    pending: save.pending,
    // Through the same conversion, so only a real difference counts.
    same: () => sameContent(fromBlocks(blocks), fromBlocks(toBlocks(saved, nextKey))),
    adopt: () => setBlocks(toBlocks(saved, nextKey)),
  });

  const update = (next: Block[]) => {
    setBlocks(next);
    setFailed(false);
    save.schedule({ date, contentJson: fromBlocks(next), expectedUpdatedAt: base() });
  };
  const edit = (key: string, patch: Partial<{ text: string; kind: EditableKind }>) =>
    update(blocks.map((b) => (b.key === key && b.kind !== "readOnly" ? { ...b, ...patch } : b)));
  const move = (index: number, by: -1 | 1) => {
    const next = [...blocks];
    const [block] = next.splice(index, 1);
    if (block) next.splice(index + by, 0, block);
    update(next);
  };

  return (
    <View style={styles.form}>
      {failed ? <Notice tone="danger">{SAVE_FAILED}</Notice> : null}
      <AppText variant="small" tone="inkMuted">
        Write **two stars** around words to make them bold.
      </AppText>
      {blocks.map((block, index) =>
        block.kind === "readOnly" ? (
          <View
            key={block.key}
            accessible
            accessibilityLabel={`Formatted on the web, read only: ${block.preview}`}
            style={[styles.readOnly, { borderLeftColor: colors.lineStrong }]}
          >
            <AppText tone="inkMuted">{block.preview || "Formatting from the web"}</AppText>
            <AppText variant="small" tone="inkMuted">
              Edit this part on the web.
            </AppText>
          </View>
        ) : (
          <View key={block.key} style={styles.block}>
            <TextInput
              accessibilityLabel={`${KIND_LABELS[block.kind]} ${index + 1}`}
              multiline
              value={block.text}
              placeholder={block.kind === "paragraph" ? "Write…" : KIND_LABELS[block.kind]}
              placeholderTextColor={colors.inkMuted}
              selectionColor={colors.accent}
              style={[
                styles.input,
                block.kind === "heading2" && text.title,
                block.kind === "heading3" && text.heading,
                {
                  color: colors.ink,
                  borderColor: colors.line,
                  backgroundColor: colors.surfaceSunken,
                },
              ]}
              onChangeText={(value) => edit(block.key, { text: value })}
            />
            <View style={styles.tools}>
              <AppText variant="small" tone="inkMuted" style={styles.grow}>
                {block.kind === "bullet"
                  ? "•"
                  : block.kind === "numbered"
                    ? `${listNumber(blocks, index)}.`
                    : ""}
              </AppText>
              <IconButton
                icon={Type}
                label={`Change block ${index + 1} type`}
                onPress={() => setKindFor(block.key)}
              />
              <IconButton
                icon={ArrowUp}
                label={`Move block ${index + 1} up`}
                disabled={index === 0}
                onPress={() => move(index, -1)}
              />
              <IconButton
                icon={ArrowDown}
                label={`Move block ${index + 1} down`}
                disabled={index === blocks.length - 1}
                onPress={() => move(index, 1)}
              />
              <IconButton
                icon={Trash2}
                label={`Delete block ${index + 1}`}
                onPress={() => update(blocks.filter((b) => b.key !== block.key))}
              />
            </View>
          </View>
        ),
      )}
      <View style={styles.add}>
        <Plus size={size.icon} color={colors.inkMuted} />
        <Button
          label="Add a paragraph"
          variant="secondary"
          onPress={() => update([...blocks, { key: nextKey(), kind: "paragraph", text: "" }])}
        />
      </View>
      <MenuSheet
        open={kindFor !== null}
        title="Block type"
        onClose={() => setKindFor(null)}
        actions={(Object.keys(KIND_LABELS) as EditableKind[]).map((kind) => ({
          label: KIND_LABELS[kind],
          onPress: () => {
            if (kindFor) edit(kindFor, { kind });
          },
        }))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[4] },
  oneThing: { flexDirection: "row", alignItems: "flex-end", gap: space[3] },
  grow: { flex: 1 },
  recent: { minHeight: size.rowH, justifyContent: "center", gap: space[1] / 2 },
  block: { gap: space[1] },
  input: {
    minHeight: size.controlH,
    borderWidth: size.border,
    borderRadius: radius.md,
    paddingHorizontal: space[3],
    paddingVertical: space[2],
    fontSize: text.body.fontSize,
    textAlignVertical: "top",
  },
  tools: { flexDirection: "row", alignItems: "center" },
  readOnly: { borderLeftWidth: size.focusRing, paddingLeft: space[3], gap: space[1] },
  add: { flexDirection: "row", alignItems: "center", gap: space[2] },
});
