"use client";

import * as React from "react";
import { EditorContent, useEditor, type JSONContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Italic, List } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, MoodControl } from "@/components/ui/field";
import { DayNavigator } from "@/components/ui/flow";
import { Input, Textarea } from "@/components/ui/input";
import { RoundCheck } from "@/components/ui/list-row";
import { Notice } from "@/components/ui/notice";
import { SkeletonText } from "@/components/ui/skeleton";
import { addDays, formatDay, todayIst } from "@/lib/dates";
import { cn } from "@/lib/utils";
import {
  SAVE_LABELS,
  useAutosave,
  useEntries,
  useEntry,
  useJournalDoc,
  type DailyEntry,
  type JournalEntry,
  type SaveState,
} from "./use-journal";

const STRIP_DAYS = 7;
const RECENT_DAYS = 14;

function SaveStatus({ state }: { state: SaveState }) {
  if (state === "idle") return null;
  return (
    <p
      role="status"
      className={cn(
        "text-small",
        state === "conflict" || state === "error" ? "text-danger" : "text-ink-muted",
      )}
    >
      {SAVE_LABELS[state]}
      {state === "conflict" ? (
        <>
          {" "}
          <button type="button" className="underline" onClick={() => window.location.reload()}>
            Reload
          </button>
        </>
      ) : null}
    </p>
  );
}

/** Journal (PRD FR-JRN-01..03, DESIGN §14.4). */
export function JournalPage() {
  const today = todayIst();
  const [date, setDate] = React.useState(today);
  const strip = useEntries(addDays(date, -(STRIP_DAYS - 1)), date);
  const recent = useEntries(addDays(today, -(RECENT_DAYS - 1)), today);
  const entry = useEntry(date);
  const doc = useJournalDoc(date);

  const status = (d: string) => {
    const e = strip.data?.find((x) => x.date === d);
    if (e?.oneThingDone) return "done" as const;
    if (e?.oneThing && d < today) return "missed" as const;
    return "none" as const;
  };

  return (
    <div className="mx-auto max-w-[720px] space-y-6">
      <div className="min-w-0 animate-rise space-y-2">
        <p className="text-eyebrow font-semibold uppercase tracking-[0.14em] text-accent">
          Reflect
        </p>
        <h1 className="text-page font-semibold desktop:text-hero">Journal</h1>
        <p className="text-body text-ink-muted">A few lines about your day.</p>
      </div>
      <DayNavigator
        date={date}
        onChange={(d) => setDate(d > today ? today : d)}
        today={today}
        strip={Array.from({ length: STRIP_DAYS }, (_, i) => {
          const d = addDays(date, i - (STRIP_DAYS - 1));
          return { date: d, status: status(d) };
        })}
      />

      {entry.isLoading ? (
        <SkeletonText lines={5} />
      ) : entry.isError ? (
        <Notice tone="danger">
          Couldn&apos;t load this day. Check your connection and try again.
        </Notice>
      ) : (
        <DailyEntryCard key={`entry-${date}`} date={date} entry={entry.data ?? null} />
      )}

      {doc.isLoading ? (
        <SkeletonText lines={4} />
      ) : doc.isError ? (
        <Notice tone="danger">Couldn&apos;t load the journal for this day.</Notice>
      ) : (
        <JournalCard key={`doc-${date}`} date={date} journal={doc.data ?? null} />
      )}

      <section aria-labelledby="recent-days">
        <h2 id="recent-days" className="mb-2 text-subheading font-semibold">
          Recent days
        </h2>
        {(recent.data ?? []).length === 0 ? (
          <p className="text-body text-ink-muted">Nothing written in the last two weeks.</p>
        ) : (
          <ul aria-label="Recent days" className="space-y-1">
            {[...(recent.data ?? [])].reverse().map((e) => (
              <li key={e.date}>
                <button
                  type="button"
                  onClick={() => setDate(e.date)}
                  className="w-full rounded-md px-3 py-2 text-left hover:bg-surface-sunken"
                >
                  <span className="block text-body font-semibold">
                    {formatDay(e.date, { weekday: true, today })}
                  </span>
                  <span className="line-clamp-1 text-small text-ink-muted">
                    {[
                      e.oneThing
                        ? `One Thing: ${e.oneThing}${e.oneThingDone ? " (done)" : ""}`
                        : null,
                      e.did,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "Mood and energy only"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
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

function DailyEntryCard({ date, entry }: { date: string; entry: DailyEntry | null }) {
  const [form, setForm] = React.useState<EntryForm>({
    oneThing: entry?.oneThing ?? "",
    oneThingDone: entry?.oneThingDone ?? false,
    did: entry?.did ?? "",
    offTrack: entry?.offTrack ?? "",
    mood: entry?.mood ?? null,
    energy: entry?.energy ?? null,
  });
  const save = useAutosave<EntryForm>(`/api/daily-entries/${date}`, entry?.updatedAt ?? null);

  const change = (patch: Partial<EntryForm>) => {
    const next = { ...form, ...patch };
    setForm(next);
    save.schedule(next);
  };

  return (
    <Card as="section" aria-labelledby="daily-entry">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle as="h2" id="daily-entry">
          Daily entry
        </CardTitle>
        <SaveStatus state={save.state} />
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-end gap-2">
          <Field label="One Thing" hint="The single must-do for the day." className="flex-1">
            {(p) => (
              <Input
                {...p}
                value={form.oneThing}
                maxLength={500}
                onChange={(e) => change({ oneThing: e.target.value })}
              />
            )}
          </Field>
          <RoundCheck
            checked={form.oneThingDone}
            label="One Thing done"
            onChange={(oneThingDone) => change({ oneThingDone })}
          />
        </div>
        <Field label="What I did" optional>
          {(p) => (
            <Textarea {...p} value={form.did} onChange={(e) => change({ did: e.target.value })} />
          )}
        </Field>
        <Field label="What pulled me off track" optional>
          {(p) => (
            <Textarea
              {...p}
              value={form.offTrack}
              onChange={(e) => change({ offTrack: e.target.value })}
            />
          )}
        </Field>
        <div className="grid gap-4 tablet:grid-cols-2">
          <MoodControl label="Mood" value={form.mood} onChange={(mood) => change({ mood })} />
          <MoodControl
            label="Energy"
            value={form.energy}
            onChange={(energy) => change({ energy })}
          />
        </div>
      </CardContent>
    </Card>
  );
}

function JournalCard({ date, journal }: { date: string; journal: JournalEntry | null }) {
  const save = useAutosave<{ contentJson: unknown }>(
    `/api/journal/${date}`,
    journal?.updatedAt ?? null,
  );
  const editor = useEditor({
    extensions: [StarterKit.configure({ heading: { levels: [2, 3] } })],
    content: (journal?.contentJson as JSONContent | undefined) ?? "",
    immediatelyRender: false,
    editorProps: {
      attributes: {
        "aria-label": "Journal",
        "aria-multiline": "true",
        role: "textbox",
        class:
          "min-h-40 rounded-md border border-line-strong bg-surface p-3 text-body focus:outline-2 focus:outline-accent [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5",
      },
    },
    onUpdate: ({ editor: e }) => save.schedule({ contentJson: e.getJSON() }),
  });

  const tool = (label: string, icon: React.ReactNode, active: boolean, run: () => void) => (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      aria-pressed={active}
      onClick={run}
      className={active ? "bg-surface-sunken" : undefined}
    >
      {icon}
    </Button>
  );

  return (
    <Card as="section" aria-labelledby="journal-card">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle as="h2" id="journal-card">
          Journal
        </CardTitle>
        <SaveStatus state={save.state} />
      </CardHeader>
      <CardContent className="space-y-2">
        <div role="toolbar" aria-label="Formatting" className="flex gap-1">
          {tool("Bold", <Bold aria-hidden="true" />, !!editor?.isActive("bold"), () =>
            editor?.chain().focus().toggleBold().run(),
          )}
          {tool("Italic", <Italic aria-hidden="true" />, !!editor?.isActive("italic"), () =>
            editor?.chain().focus().toggleItalic().run(),
          )}
          {tool(
            "Bulleted list",
            <List aria-hidden="true" />,
            !!editor?.isActive("bulletList"),
            () => editor?.chain().focus().toggleBulletList().run(),
          )}
        </div>
        <EditorContent editor={editor} />
      </CardContent>
    </Card>
  );
}
