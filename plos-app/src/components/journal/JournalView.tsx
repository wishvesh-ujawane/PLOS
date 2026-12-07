"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Save, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { useJournalDay, useJournalList, useUpsertJournal } from "@/hooks/useJournal";
import { formatDateWithWeekday, todayIsoIst } from "@/lib/utils";

const MOODS = ["😊", "🙂", "😐", "😕", "😣", "🔥", "🧘"];

function todayISO(): string {
  // Anchor "today" to the user's IST calendar day rather than the browser's
  // local timezone, so the journal is consistent across devices.
  return todayIsoIst();
}

function shiftDay(iso: string, delta: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

function fmtPretty(iso: string): string {
  // "Monday, 15-06-2026" — weekday + DD-MM-YYYY in IST.
  const d = new Date(iso + "T00:00:00Z");
  return formatDateWithWeekday(d);
}

export function JournalView() {
  const [date, setDate] = useState<string>(todayISO());
  const [text, setText] = useState("");
  const [mood, setMood] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [q, setQ] = useState("");

  const { data: entry, isLoading } = useJournalDay(date);
  const { data: recent } = useJournalList(q || undefined);
  const upsertMut = useUpsertJournal();

  // Sync editor state when day changes / loaded
  useEffect(() => {
    setText(entry?.contentText ?? "");
    setMood(entry?.mood ?? null);
    setDirty(false);
  }, [entry, date]);

  const wordCount = useMemo(() => text.trim().split(/\s+/).filter(Boolean).length, [text]);

  async function save() {
    try {
      await upsertMut.mutateAsync({ date, mood, contentText: text });
      toast.success("Saved");
      setDirty(false);
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  // Cmd/Ctrl+S
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        save();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, mood, date]);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setDate((d) => shiftDay(d, -1))}
              aria-label="Previous day"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="rounded-md border border-input bg-background px-3 py-1.5 text-sm"
            />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setDate((d) => shiftDay(d, 1))}
              aria-label="Next day"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setDate(todayISO())}>
              Today
            </Button>
          </div>
          <Button size="sm" onClick={save} disabled={upsertMut.isPending || !dirty}>
            <Save className="h-4 w-4" /> {upsertMut.isPending ? "Saving…" : "Save"}
          </Button>
        </div>

        <header>
          <h1 className="text-xl font-semibold">{fmtPretty(date)}</h1>
          <p className="text-xs text-muted-foreground">
            {wordCount} words {dirty && "· unsaved"}
          </p>
        </header>

        <div className="flex flex-wrap gap-1.5">
          {MOODS.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMood((cur) => (cur === m ? null : m));
                setDirty(true);
              }}
              className={
                "rounded-md border px-2.5 py-1 text-base transition " +
                (mood === m
                  ? "border-primary bg-primary/15"
                  : "border-input hover:border-primary/60")
              }
            >
              {m}
            </button>
          ))}
        </div>

        {isLoading ? (
          <Skeleton className="h-[420px] w-full" />
        ) : (
          <Textarea
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setDirty(true);
            }}
            placeholder="What's on your mind today?"
            className="min-h-[420px] resize-y leading-relaxed"
          />
        )}
      </section>

      <aside className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search entries…"
            className="pl-8"
          />
        </div>
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Recent
        </h2>
        <ul className="space-y-1">
          {recent?.map((r) => {
            const day = typeof r.date === "string" ? r.date.slice(0, 10) : "";
            return (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => setDate(day)}
                  className={
                    "flex w-full items-start gap-2 rounded-md p-2 text-left text-xs transition hover:bg-surface-sunken " +
                    (day === date ? "bg-surface-sunken" : "")
                  }
                >
                  {r.mood && <span className="text-base leading-none">{r.mood}</span>}
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-foreground">{day}</div>
                    <div className="truncate text-muted-foreground">
                      {r.contentText.slice(0, 80) || "—"}
                    </div>
                  </div>
                </button>
              </li>
            );
          })}
          {recent && recent.length === 0 && (
            <li className="text-xs text-muted-foreground">No entries yet.</li>
          )}
        </ul>
      </aside>
    </div>
  );
}
