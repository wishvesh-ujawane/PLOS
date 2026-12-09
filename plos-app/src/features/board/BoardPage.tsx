"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CalendarCheck, CheckCircle2, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ActionItem, RoundCheck, type SnoozeChoice } from "@/components/ui/list-row";
import { Notice } from "@/components/ui/notice";
import { SkeletonRegion } from "@/components/ui/skeleton";
import { Money } from "@/components/ui/stat";
import { notify } from "@/components/ui/toast";
import { FocusCard, VisionBoard } from "@/features/focus/FocusAndVisions";
import { useMe } from "@/features/onboarding/use-onboarding";
import { durationLabel, nowAndNext } from "@/features/planning/timeline";
import { addDays, formatDay, formatMinutes, formatTime, istMinutes, todayIst } from "@/lib/dates";
import { PILLARS, isPillarKey } from "@/lib/pillars";
import { ApiError, apiFetch, newIdempotencyKey } from "@/lib/query";
import { cn } from "@/lib/utils";
import { DayRail, type RailBlock } from "./DayRail";
import { TodayProgress, type BoardProgress } from "./TodayProgress";
import { WhyDialog, type WhyLine } from "./WhyDialog";

/** Mirrors `BoardDto` (src/server/board/service.ts, API §7.3). */
interface RankedItem {
  candidateKey: string;
  kind: "TASK" | "GOAL_GAP" | "KEY_DATE" | "NUDGE";
  refId: string;
  title: string;
  pillarKey: string | null;
  reason: string;
  reasonSource: "RULE" | "AI";
  firstStep: string;
  effortMin: number;
  linkUrl: string | null;
  why: WhyLine[];
}
interface Nudge {
  id: string;
  title: string;
  body: string;
  linkUrl: string | null;
}
interface Board {
  date: string;
  dayStarted: boolean;
  alerts: Nudge[];
  alertCount: number;
  dailyEntry: {
    oneThing: string | null;
    oneThingDone: boolean;
    oneThingDoneAt: string | null;
    updatedAt: string;
  } | null;
  oneThingSuggestion: string | null;
  doNow: RankedItem[];
  today: RankedItem[];
  dayBlocks: RailBlock[];
  progress: BoardProgress;
  approvals: { count: number; top: Array<{ id: string; title: string; reason: string | null }> };
  pillars: Array<{
    id: string;
    key: string;
    name: string;
    score: number | null;
    scoreDelta: number | null;
    headlineSignal: string | null;
    nextText: string | null;
  }>;
  focus: { dayNumber: number } | null;
  keyDates: Array<{
    keyDate: { id: string; title: string; personId: string | null };
    daysAway: number;
  }>;
  aiStatus: "OK" | "FALLBACK";
  secondIncome: { last30Days: string; target: string | null };
  jobsStopped: boolean;
  backupOverdue: boolean;
}

export const BOARD_KEY = ["board"] as const;
const KEY_DATE_DAYS = 14;

function message(err: unknown): string {
  return err instanceof ApiError
    ? err.message
    : "Couldn't save. Check your connection and try again.";
}

/** The Life Board (PRD §7.1, DESIGN §14.1): the home page, from one request. */
export function BoardPage() {
  const client = useQueryClient();
  const today = todayIst();
  const board = useQuery({
    queryKey: [...BOARD_KEY, today],
    queryFn: () => apiFetch<Board>(`/api/board?date=${today}`),
  });
  const me = useMe();
  const [error, setError] = React.useState<string | null>(null);
  const [snoozing, setSnoozing] = React.useState<RankedItem | null>(null);
  const [explaining, setExplaining] = React.useState<RankedItem | null>(null);
  // Ticked items show as done straight away; the refreshed ranking then drops them.
  const [finished, setFinished] = React.useState<ReadonlySet<string>>(new Set());

  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: BOARD_KEY }),
      client.invalidateQueries({ queryKey: ["tasks"] }),
    ]);
  async function run(action: () => Promise<unknown>, done?: string) {
    setError(null);
    try {
      await action();
      if (done) notify(done);
      await refresh();
    } catch (err) {
      setError(message(err));
    }
  }

  const feedback = (item: RankedItem, kind: "SNOOZE" | "NOT_RELEVANT", untilDate?: string) =>
    run(
      () =>
        apiFetch("/api/ranking/feedback", {
          method: "POST",
          body: { candidateKey: item.candidateKey, kind, ...(untilDate ? { untilDate } : {}) },
        }),
      kind === "SNOOZE" && untilDate
        ? `Snoozed until ${formatDay(untilDate, { today })}`
        : "Hidden for 14 days",
    );

  function snooze(item: RankedItem, choice: SnoozeChoice) {
    if (choice === "pick-date") return setSnoozing(item);
    void feedback(item, "SNOOZE", addDays(today, choice === "next-week" ? 7 : 1));
  }

  function open(item: RankedItem) {
    if (!item.linkUrl) return;
    if (item.kind === "NUDGE") void apiFetch(`/api/nudges/${item.refId}/act`, { method: "POST" });
    window.location.assign(item.linkUrl);
  }

  function complete(item: RankedItem) {
    if (item.kind !== "TASK") return open(item);
    setFinished((prev) => new Set(prev).add(item.candidateKey));
    void run(() => apiFetch(`/api/tasks/${item.refId}/complete`, { method: "POST" }), "Done").then(
      () =>
        setFinished((prev) => {
          const next = new Set(prev);
          next.delete(item.candidateKey);
          return next;
        }),
    );
  }

  const list = (rows: RankedItem[], label: string, offset = 0) => (
    <ul aria-label={label}>
      {rows.map((item, i) => (
        <ActionItem
          key={item.candidateKey}
          rank={offset + i + 1}
          title={item.title}
          reason={item.reason}
          pillar={item.pillarKey && isPillarKey(item.pillarKey) ? item.pillarKey : undefined}
          effort={durationLabel(item.effortMin)}
          done={finished.has(item.candidateKey)}
          onToggle={() => complete(item)}
          onWhy={() => setExplaining(item)}
          onSnooze={(choice) => snooze(item, choice)}
          onNotRelevant={() => void feedback(item, "NOT_RELEVANT")}
        />
      ))}
    </ul>
  );

  if (board.isError) {
    return (
      <Notice tone="danger">
        Couldn&apos;t load your Board. Nothing was changed. Refresh the page to try again.
      </Notice>
    );
  }
  const b = board.data;
  if (!b) {
    return <SkeletonRegion label="Loading your Board" lines={3} />;
  }

  const keyDates = b.keyDates.filter((k) => k.daysAway <= KEY_DATE_DAYS);
  const isToday = b.date === today;
  const { now: current, next: upcoming } = isToday
    ? nowAndNext(b.dayBlocks, istMinutes())
    : { now: null, next: null };

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-display font-semibold">{formatDay(b.date, { weekday: true })}</h1>
          {b.focus ? (
            <p className="text-small text-ink-muted">Day {b.focus.dayNumber} of 90</p>
          ) : null}
        </div>
        {!b.dayStarted ? (
          <Link href="/today" className={buttonVariants({ variant: "secondary" })}>
            <CalendarCheck aria-hidden="true" />
            Plan your day
          </Link>
        ) : null}
      </header>

      {error ? <Notice tone="danger">{error}</Notice> : null}
      {me.data && !me.data.user.onboardedAt ? (
        <Notice
          tone="neutral"
          action={
            <Link
              href="/onboarding"
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              Set up
            </Link>
          }
        >
          Let&apos;s set up your board: bring in your Life-Board, profile and routine.
        </Notice>
      ) : null}
      {b.jobsStopped ? (
        <Notice tone="danger">
          Scheduled jobs aren&apos;t running, so reminders and the morning brief are paused.
        </Notice>
      ) : null}
      {b.backupOverdue ? (
        <Notice tone="attention">
          Your last database backup is more than 35 days old. Run the backup (see the runbook).
        </Notice>
      ) : null}
      {b.aiStatus === "FALLBACK" ? (
        <Notice tone="neutral">AI is paused. Showing rule-based suggestions.</Notice>
      ) : null}

      <div className="grid gap-5 desktop:grid-cols-3">
        <div className="space-y-5 desktop:col-span-2">
          <CaptureBox onSaved={() => void refresh()} />
          <AlertsCard board={b} onChange={() => void refresh()} />
          <OneThingCard board={b} onChange={() => void refresh()} />
          <TodayProgress
            progress={b.progress}
            oneThing={{
              text: b.dailyEntry?.oneThing ?? null,
              done: !!b.dailyEntry?.oneThingDone,
            }}
          />

          {b.doNow.length > 0 ? (
            <Card as="section" aria-labelledby="do-now">
              <CardHeader>
                <CardTitle as="h2" id="do-now">
                  Do now
                </CardTitle>
              </CardHeader>
              <CardContent>{list(b.doNow, "Do now")}</CardContent>
            </Card>
          ) : null}

          {b.today.length > 0 || current || upcoming ? (
            <Card as="section" aria-labelledby="today-list">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <CardTitle as="h2" id="today-list">
                  Today
                </CardTitle>
                <Link
                  href="/tasks"
                  className="text-small font-semibold text-accent hover:underline"
                >
                  All tasks
                </Link>
              </CardHeader>
              <CardContent className="space-y-2">
                {current || upcoming ? (
                  <p className="text-small text-ink-muted">
                    <Link href="/planning" className="hover:underline">
                      {current ? (
                        <>
                          <span className="font-semibold text-ink">Now:</span> {current.title} ·
                          until {formatMinutes(current.endMin)}
                        </>
                      ) : null}
                      {current && upcoming ? " · " : null}
                      {upcoming ? (
                        <>
                          <span className="font-semibold text-ink">Next:</span> {upcoming.title} at{" "}
                          {formatMinutes(upcoming.startMin)}
                        </>
                      ) : null}
                    </Link>
                  </p>
                ) : null}
                {list(b.today, "Today", b.doNow.length)}
              </CardContent>
            </Card>
          ) : null}
        </div>

        <aside aria-label="More for today" className="space-y-5">
          <DayRail date={b.date} isToday={isToday} blocks={b.dayBlocks} />
          {b.approvals.count > 0 ? (
            <Card as="section" aria-labelledby="approvals-card">
              <CardHeader className="flex flex-row items-center justify-between gap-2">
                <CardTitle as="h2" id="approvals-card">
                  Approvals ({b.approvals.count})
                </CardTitle>
                <Link
                  href="/approvals"
                  className="text-small font-semibold text-accent hover:underline"
                >
                  Review all
                </Link>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2">
                  {b.approvals.top.map((a) => (
                    <li key={a.id} className="text-body">
                      <p className="font-semibold">{a.title}</p>
                      {a.reason ? <p className="text-small text-ink-muted">{a.reason}</p> : null}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ) : null}

          {keyDates.length > 0 ? (
            <Card as="section" aria-labelledby="key-dates-card">
              <CardHeader>
                <CardTitle as="h2" id="key-dates-card">
                  Key dates
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2">
                  {keyDates.map((k) => (
                    <li
                      key={k.keyDate.id}
                      className="flex items-center justify-between gap-2 text-body"
                    >
                      <Link
                        href={
                          k.keyDate.personId ? `/relations/${k.keyDate.personId}` : "/relations"
                        }
                        className="truncate hover:underline"
                      >
                        {k.keyDate.title}
                      </Link>
                      <span
                        className={cn(
                          "shrink-0 text-small",
                          k.daysAway <= 7 ? "font-semibold text-attention" : "text-ink-muted",
                        )}
                      >
                        {k.daysAway === 0
                          ? "Today"
                          : k.daysAway === 1
                            ? "Tomorrow"
                            : `In ${k.daysAway} days`}
                      </span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ) : null}

          <FocusCard />
        </aside>
      </div>

      <section aria-labelledby="pillars-heading" className="space-y-3">
        <h2 id="pillars-heading" className="text-heading font-semibold">
          Pillars
        </h2>
        <ul className="grid gap-3 tablet:grid-cols-2 desktop:grid-cols-4">
          {b.pillars.map((p) => {
            const meta = isPillarKey(p.key) ? PILLARS[p.key] : null;
            const Icon = meta?.icon;
            return (
              <li
                key={p.id}
                className="rounded-lg border border-l-[3px] border-line bg-surface p-4"
                style={meta ? { borderLeftColor: meta.color } : undefined}
              >
                <h3 className="flex items-center gap-2 text-body font-semibold">
                  {Icon ? <Icon aria-hidden="true" className="size-4" /> : null}
                  <Link
                    href={`/pillars/${meta?.slug ?? p.key.toLowerCase()}`}
                    className="hover:underline"
                  >
                    {p.name}
                  </Link>
                </h3>
                <p className="mt-1 text-heading font-semibold tabular">
                  {p.score !== null ? (
                    <>
                      {`${p.score}/10`}
                      {p.scoreDelta ? (
                        <span className="ml-2 text-small font-normal text-ink-muted">
                          {`${p.scoreDelta > 0 ? "+" : "−"}${Math.abs(p.scoreDelta)} since last week`}
                        </span>
                      ) : null}
                    </>
                  ) : (
                    <span className="text-body font-normal text-ink-muted">Not rated</span>
                  )}
                </p>
                {p.headlineSignal ? (
                  <p className="mt-1 text-small font-semibold text-attention">{p.headlineSignal}</p>
                ) : null}
                {p.nextText ? (
                  <p className="mt-1 text-small text-ink-muted">Next: {p.nextText}</p>
                ) : null}
                {p.key === "BUSINESS" ? (
                  <p className="mt-2 text-small">
                    <Link href="/businesses" className="hover:underline">
                      Second income: <Money value={b.secondIncome.last30Days} compact />
                      {b.secondIncome.target ? (
                        <>
                          {" "}
                          of <Money value={b.secondIncome.target} compact /> a month
                        </>
                      ) : (
                        " in 30 days · set a target"
                      )}
                    </Link>
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>

      <VisionBoard />

      <WhyDialog
        item={explaining}
        onClose={() => setExplaining(null)}
        onOpenSource={() => {
          const item = explaining;
          setExplaining(null);
          if (item) open(item);
        }}
      />
      <SnoozeDialog
        item={snoozing}
        onClose={() => setSnoozing(null)}
        onPick={(date) => {
          const item = snoozing;
          setSnoozing(null);
          if (item) void feedback(item, "SNOOZE", date);
        }}
      />
    </div>
  );
}

function CaptureBox({ onSaved }: { onSaved: () => void }) {
  const [text, setText] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  async function save() {
    const content = text.trim();
    if (!content) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch("/api/inbox", {
        method: "POST",
        body: { content },
        idempotencyKey: newIdempotencyKey(),
      });
      setText("");
      notify("Saved to Inbox");
      onSaved();
    } catch (err) {
      setError(message(err));
    } finally {
      setSaving(false);
    }
  }
  return (
    <form
      className="hidden items-end gap-2 tablet:flex"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="flex-1">
        <Field label="Capture to Inbox" error={error ?? undefined}>
          {(p) => (
            <Input {...p} value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} />
          )}
        </Field>
      </div>
      <Button type="submit" variant="secondary" loading={saving}>
        Save
      </Button>
    </form>
  );
}

function AlertsCard({ board, onChange }: { board: Board; onChange: () => void }) {
  const empty = board.alerts.length === 0;
  const [dismissing, setDismissing] = React.useState<string | null>(null);
  return (
    <Card
      as="section"
      aria-labelledby="alerts-card"
      className={cn("border-l-[5px]", empty ? "border-l-accent" : "border-l-attention")}
    >
      <CardHeader>
        <CardTitle as="h2" id="alerts-card" className="flex items-center gap-2">
          {empty ? (
            <CheckCircle2 aria-hidden="true" className="size-5 text-accent" />
          ) : (
            <AlertTriangle aria-hidden="true" className="size-5 text-attention" />
          )}
          {empty ? "Nothing needs your attention" : `Needs your attention (${board.alertCount})`}
        </CardTitle>
      </CardHeader>
      {empty ? null : (
        <CardContent>
          <ul aria-label="Alerts" className="space-y-3">
            {board.alerts.map((n) => (
              <li key={n.id} className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-body font-semibold">
                    {n.linkUrl ? (
                      <Link
                        href={n.linkUrl}
                        className="hover:underline"
                        onClick={() => void apiFetch(`/api/nudges/${n.id}/act`, { method: "POST" })}
                      >
                        {n.title}
                      </Link>
                    ) : (
                      n.title
                    )}
                  </p>
                  <p className="text-small text-ink-muted">{n.body}</p>
                </div>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Dismiss '${n.title}'`}
                  loading={dismissing === n.id}
                  onClick={() => {
                    setDismissing(n.id);
                    void apiFetch(`/api/nudges/${n.id}/dismiss`, { method: "POST" })
                      .then(onChange)
                      .finally(() => setDismissing(null));
                  }}
                >
                  <X aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
          {board.alertCount > board.alerts.length ? (
            <p className="mt-2 text-small text-ink-muted">
              And {board.alertCount - board.alerts.length} more, lower priority.
            </p>
          ) : null}
        </CardContent>
      )}
    </Card>
  );
}

function OneThingCard({ board, onChange }: { board: Board; onChange: () => void }) {
  const entry = board.dailyEntry;
  const [editing, setEditing] = React.useState(false);
  const [text, setText] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const value = entry?.oneThing ?? null;

  async function save(body: Record<string, unknown>) {
    setError(null);
    setSaving(true);
    try {
      await apiFetch(`/api/daily-entries/${board.date}`, {
        method: "PUT",
        body: { ...body, ...(entry ? { expectedUpdatedAt: entry.updatedAt } : {}) },
      });
      setEditing(false);
      onChange();
    } catch (err) {
      setError(message(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card as="section" aria-labelledby="one-thing" className="border-l-[5px] border-l-accent">
      <CardContent className="space-y-2 p-4">
        <h2 id="one-thing" className="text-eyebrow font-semibold uppercase text-ink-muted">
          One Thing today
        </h2>
        {error ? <Notice tone="danger">{error}</Notice> : null}
        {editing || (!value && !board.oneThingSuggestion) ? (
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void save({ oneThing: text });
            }}
          >
            <div className="flex-1">
              <Field label="Your One Thing">
                {(p) => (
                  <Input
                    {...p}
                    value={text}
                    maxLength={500}
                    onChange={(e) => setText(e.target.value)}
                  />
                )}
              </Field>
            </div>
            <Button type="submit" loading={saving}>
              Set
            </Button>
          </form>
        ) : value ? (
          <div className="flex items-center gap-2">
            <RoundCheck
              size="large"
              checked={!!entry?.oneThingDone}
              onChange={(done) => void save({ oneThingDone: done })}
              label={`Mark '${value}' done`}
            />
            <p
              className={cn(
                "flex-1 text-subheading font-semibold",
                entry?.oneThingDone && "text-ink-muted line-through",
              )}
            >
              {value}
            </p>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setText(value);
                setEditing(true);
              }}
            >
              Change
            </Button>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-subheading font-semibold">{board.oneThingSuggestion}</p>
            <p className="flex flex-wrap items-center gap-2 text-small text-ink-muted">
              Suggested from your top task.
              <Button
                size="sm"
                loading={saving}
                onClick={() => void save({ oneThing: board.oneThingSuggestion })}
              >
                Accept
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setText("");
                  setEditing(true);
                }}
              >
                Change
              </Button>
            </p>
          </div>
        )}
        {entry?.oneThingDone && entry.oneThingDoneAt ? (
          <p className="text-small text-ink-muted">
            Done at {formatTime(new Date(entry.oneThingDoneAt))}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function SnoozeDialog({
  item,
  onClose,
  onPick,
}: {
  item: RankedItem | null;
  onClose: () => void;
  onPick: (date: string) => void;
}) {
  const [date, setDate] = React.useState(() => addDays(todayIst(), 2));
  return (
    <Dialog
      open={item !== null}
      onOpenChange={(o) => !o && onClose()}
      title={`Snooze '${item?.title ?? ""}'`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => onPick(date)}>Snooze</Button>
        </>
      }
    >
      <Field label="Hide until">
        {(p) => (
          <Input
            {...p}
            type="date"
            min={addDays(todayIst(), 1)}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        )}
      </Field>
    </Dialog>
  );
}
