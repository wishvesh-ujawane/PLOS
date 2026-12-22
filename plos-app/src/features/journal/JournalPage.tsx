"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { SplitPanes } from "@/components/layout/SplitView";
import { ITEM_PARAM, withItem } from "@/components/layout/split-selection";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, MoodControl } from "@/components/ui/field";
import { DayNavigator } from "@/components/ui/flow";
import { Input, Textarea } from "@/components/ui/input";
import { RoundCheck } from "@/components/ui/list-row";
import { Notice } from "@/components/ui/notice";
import { SkeletonText } from "@/components/ui/skeleton";
import { useUnsavedGuard } from "@/components/ui/use-unsaved-guard";
import { addDays, formatDay, isIsoDate, todayIst } from "@/lib/dates";
import { joinText } from "@/lib/tiptap";
import { DESKTOP_UP, useMediaQuery } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";
import { SaveStatus } from "./SaveStatus";
import {
  JOURNAL_KEY,
  useAutosave,
  useEntries,
  useEntry,
  useJournalDoc,
  type DailyEntry,
} from "./use-journal";

// The rich-text editor is the largest library in the app; it loads after the daily entry.
const JournalCard = dynamic(() => import("./JournalEditor").then((m) => m.JournalCard), {
  ssr: false,
  loading: () => <SkeletonText lines={4} />,
});

const STRIP_DAYS = 7;
const RECENT_DAYS = 14;

/**
 * Journal (PRD FR-JRN-01..03, DESIGN §14.4): the day at reading width, with the recent days
 * beside it from 1024 px (§8.30) and below it on smaller screens. The day is in the URL
 * (`?item=YYYY-MM-DD`; none = the day the page was opened on, also after midnight: the day
 * being written never changes by itself).
 */
export function JournalPage() {
  const today = todayIst();
  const urlDay = useSearchParams().get(ITEM_PARAM);
  const [openedOn, setOpenedOn] = React.useState(today);
  const date = urlDay && isIsoDate(urlDay) && urlDay <= today ? urlDay : openedOn;
  const beside = useMediaQuery(DESKTOP_UP);
  const setDate = (day: string) => {
    const { pathname, search } = window.location;
    if (day >= today) setOpenedOn(today);
    const next = withItem(search, day < today ? day : null);
    if (next !== search) window.history.pushState(null, "", `${pathname}${next}`);
  };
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

  const days = (
    <section aria-labelledby="recent-days">
      <h2 id="recent-days" className="mb-2 text-subheading font-semibold">
        Recent days
      </h2>
      {(recent.data ?? []).length === 0 ? (
        <p className="text-body text-ink-muted">Nothing written in the last two weeks.</p>
      ) : (
        <ul aria-label="Recent days" className="space-y-1" data-split-rows>
          {[...(recent.data ?? [])].reverse().map((e) => (
            <li key={e.date}>
              <button
                type="button"
                onClick={() => setDate(e.date)}
                aria-current={beside && e.date === date ? "date" : undefined}
                className={cn(
                  "w-full rounded-md px-3 py-2 text-left",
                  beside && e.date === date ? "bg-accent-soft" : "hover:bg-surface-sunken",
                )}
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
  );

  const page = (
    <div className="mx-auto w-full max-w-[720px] space-y-6">
      <div className="min-w-0 animate-rise space-y-2">
        <p className="text-eyebrow font-semibold uppercase tracking-[0.14em] text-accent">
          Reflect
        </p>
        <h1 className="text-page font-semibold desktop:text-hero">Journal</h1>
        <p className="text-body text-ink-muted">A few lines about your day.</p>
      </div>
      <DayNavigator
        date={date}
        onChange={setDate}
        today={today}
        strip={Array.from({ length: STRIP_DAYS }, (_, i) => {
          const d = addDays(date, i - (STRIP_DAYS - 1));
          return { date: d, status: status(d) };
        })}
      />

      {entry.isLoading ? (
        <SkeletonText lines={5} />
      ) : entry.isError && entry.data === undefined ? (
        <Notice tone="danger">
          Couldn&apos;t load this day. Check your connection and try again.
        </Notice>
      ) : (
        <DailyEntryCard key={`entry-${date}`} date={date} entry={entry.data ?? null} />
      )}

      {doc.isLoading ? (
        <SkeletonText lines={4} />
      ) : doc.isError && doc.data === undefined ? (
        <Notice tone="danger">Couldn&apos;t load the journal for this day.</Notice>
      ) : (
        <JournalCard key={`doc-${date}`} date={date} journal={doc.data ?? null} />
      )}

      {beside ? null : days}
    </div>
  );

  return (
    <SplitPanes
      from="desktop"
      narrow="detail"
      width="narrow"
      listLabel="Journal days"
      list={beside ? days : null}
      detailProps={{
        "aria-label": "Journal day",
        className: "desktop:overflow-y-auto desktop:px-8 desktop:pb-12 desktop:pt-8",
      }}
    >
      {page}
    </SplitPanes>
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

function DailyEntryCard({ date, entry }: { date: string; entry: DailyEntry | null }) {
  const [form, setForm] = React.useState<EntryForm>(() => formOf(entry));
  /** Only what was changed here is sent, so the rest of the day is never touched. */
  const touched = React.useRef<Partial<EntryForm>>({});
  const save = useAutosave<Partial<EntryForm>, DailyEntry>(
    `/api/daily-entries/${date}`,
    [...JOURNAL_KEY, "entry", date],
    entry?.updatedAt ?? null,
    // Both texts are kept; the One Thing and the ratings hold one value, so the newest wins.
    (other, mine) => ({
      ...mine,
      ...(mine.did !== undefined ? { did: joinText(other.did, mine.did) } : {}),
      ...(mine.offTrack !== undefined ? { offTrack: joinText(other.offTrack, mine.offTrack) } : {}),
    }),
  );
  useUnsavedGuard(save.state === "conflict" || save.state === "error");

  const show = (next: DailyEntry | null) => {
    touched.current = {};
    setForm(formOf(next));
  };
  // Changed on another device, and nothing here is unsent: show it.
  const { adopt } = save;
  React.useEffect(() => {
    if (adopt(entry?.updatedAt)) show(entry);
  }, [adopt, entry]);

  const change = (patch: Partial<EntryForm>) => {
    setForm((form) => ({ ...form, ...patch }));
    touched.current = { ...touched.current, ...patch };
    save.schedule(touched.current);
  };

  return (
    <Card as="section" aria-labelledby="daily-entry">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle as="h2" id="daily-entry">
          Daily entry
        </CardTitle>
        <SaveStatus
          state={save.state}
          keepLabel="Keep both"
          onKeepMine={async () => {
            const result = await save.keepMine();
            if (result) setForm({ ...formOf(result.other), ...result.kept });
          }}
          onUseOther={async () => show(await save.useOther())}
        />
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
        <div className="grid gap-4 tablet:grid-cols-2 desktop:grid-cols-1 wide:grid-cols-2">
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
