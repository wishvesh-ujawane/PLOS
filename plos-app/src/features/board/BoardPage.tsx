"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Bell,
  CalendarCheck,
  CalendarDays,
  CheckCircle2,
  Target,
  X,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ActionItem, type SnoozeChoice } from "@/components/ui/list-row";
import { StatusChip } from "@/components/ui/badge";
import { Notice } from "@/components/ui/notice";
import { CaptureForm } from "@/components/layout/CaptureForm";
import { PageHeader } from "@/components/layout/PageHeader";
import { useToday } from "@/components/layout/use-today";
import { SkeletonRegion } from "@/components/ui/skeleton";
import { notify } from "@/components/ui/toast";
import { FocusCard, VisionBoard } from "@/features/focus/FocusAndVisions";
import { useMe } from "@/features/onboarding/use-onboarding";
import { durationLabel, nowAndNext } from "@/features/planning/timeline";
import { addDays, formatDay, formatMinutes, istMinutes, todayIst } from "@/lib/dates";
import { isPillarKey } from "@/lib/pillars";
import { ApiError, apiFetch, queryKeys, refreshAfter } from "@/lib/query";
import { useMediaQuery } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";
import { DayRail, type RailBlock } from "./DayRail";
import { OneThingHero } from "./OneThingHero";
import { PillarGrid } from "./PillarGrid";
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

const KEY_DATE_DAYS = 14;
const PHONE = "(max-width: 699.98px)";
/** What stands in for the tick on items that aren't tasks: they're opened, not completed. */
const KIND_ICON = { GOAL_GAP: Target, KEY_DATE: CalendarDays, NUDGE: Bell } as const;

function message(err: unknown): string {
  return err instanceof ApiError
    ? err.message
    : "Couldn't save. Check your connection and try again.";
}

/** The Life Board (PRD §7.1, DESIGN §14.1): the home page, from one request. */
export function BoardPage() {
  const client = useQueryClient();
  const router = useRouter();
  const today = useToday();
  const phone = useMediaQuery(PHONE);
  const board = useQuery({
    queryKey: queryKeys.board(today),
    queryFn: () => apiFetch<Board>(`/api/board?date=${today}`),
    // At midnight, yesterday's Board (and anything being typed on it) stays until today's arrives.
    placeholderData: keepPreviousData,
  });
  const me = useMe();
  const [error, setError] = React.useState<string | null>(null);
  const [snoozing, setSnoozing] = React.useState<RankedItem | null>(null);
  const [explaining, setExplaining] = React.useState<RankedItem | null>(null);
  // Ticked items show as done straight away; the refreshed ranking then drops them.
  const [finished, setFinished] = React.useState<ReadonlySet<string>>(new Set());

  const refresh = () => refreshAfter(client, "tasks");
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
        : "Shown less for 14 days",
    );

  function snooze(item: RankedItem, choice: SnoozeChoice) {
    if (choice === "pick-date") return setSnoozing(item);
    void feedback(item, "SNOOZE", addDays(today, choice === "next-week" ? 7 : 1));
  }

  /** Opening a nudge deals with it, so it leaves the Board. A failure only means it stays. */
  function opened(item: RankedItem) {
    if (item.kind !== "NUDGE") return;
    void apiFetch(`/api/nudges/${item.refId}/act`, { method: "POST" }).then(refresh, () => {});
  }

  function complete(item: RankedItem) {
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
          {...(item.kind === "TASK"
            ? { done: finished.has(item.candidateKey), onToggle: () => complete(item) }
            : {
                icon: KIND_ICON[item.kind],
                openHref: item.linkUrl,
                onOpen: () => opened(item),
              })}
          onWhy={() => setExplaining(item)}
          onSnooze={(choice) => snooze(item, choice)}
          onNotRelevant={() => void feedback(item, "NOT_RELEVANT")}
        />
      ))}
    </ul>
  );

  const retry = (
    <Button
      size="sm"
      variant="secondary"
      loading={board.isFetching}
      onClick={() => void board.refetch()}
    >
      Try again
    </Button>
  );
  const b = board.data;
  // PRD §14.2: a failed refresh keeps the last good Board on screen with a Retry.
  if (!b && board.isError) {
    return (
      <Notice tone="danger" action={retry}>
        Couldn&apos;t load your Board. Nothing was changed. Check your connection and try again.
      </Notice>
    );
  }
  if (!b) {
    return <SkeletonRegion label="Loading your Board" lines={3} />;
  }

  const keyDates = b.keyDates.filter((k) => k.daysAway <= KEY_DATE_DAYS);
  const isToday = b.date === today;
  const { now: current, next: upcoming } = isToday
    ? nowAndNext(b.dayBlocks, istMinutes())
    : { now: null, next: null };

  const progress = (
    <div key="progress" className="max-tablet:order-last">
      <TodayProgress
        progress={b.progress}
        oneThing={{
          text: b.dailyEntry?.oneThing ?? null,
          done: !!b.dailyEntry?.oneThingDone,
        }}
      />
    </div>
  );

  return (
    <div className="mx-auto max-w-[1280px] space-y-6">
      <PageHeader
        eyebrow={formatDay(b.date, { weekday: true })}
        title={isToday ? "Today" : formatDay(b.date, { weekday: true })}
        description={
          b.focus
            ? `Day ${b.focus.dayNumber} of 90. Your focus, schedule and progress at a glance.`
            : "Your focus, schedule and progress at a glance."
        }
        actions={
          <>
            {b.alerts.length === 0 ? (
              <StatusChip tone="ok" className="gap-1.5 px-3 py-1">
                <CheckCircle2 aria-hidden="true" className="size-4" />
                Nothing needs your attention
              </StatusChip>
            ) : null}
            {!b.dayStarted ? (
              <Link href="/today" className={buttonVariants({ variant: "secondary" })}>
                <CalendarCheck aria-hidden="true" />
                Plan your day
              </Link>
            ) : null}
          </>
        }
      />

      {board.isError ? (
        <Notice tone="danger" action={retry}>
          Couldn&apos;t refresh your Board. Nothing was changed; this is what it showed last.
        </Notice>
      ) : null}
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

      <div className="grid gap-6 desktop:grid-cols-3">
        {/* DESIGN §14.1: on phones Today's progress follows Today. CSS does it for the first
            paint; then the DOM order follows, so reading and focus order match the screen. */}
        <div className="flex min-w-0 flex-col gap-6 desktop:col-span-2">
          {b.alerts.length > 0 ? <AlertsCard board={b} onChange={() => void refresh()} /> : null}
          <OneThingHero board={b} onChange={() => void refreshAfter(client, "dailyEntry")} />
          {phone ? null : progress}
          <Card key="capture" className="hidden tablet:block">
            <CardContent>
              <CaptureForm inline />
            </CardContent>
          </Card>

          <Card key="do-now" as="section" aria-labelledby="do-now">
            <CardHeader>
              <CardTitle as="h2" id="do-now">
                Do now
              </CardTitle>
            </CardHeader>
            <CardContent>
              {b.doNow.length > 0 ? (
                list(b.doNow, "Do now")
              ) : (
                <p className="text-small text-ink-muted">
                  Nothing urgent. Pick from Today or capture an idea.
                </p>
              )}
            </CardContent>
          </Card>

          {b.today.length > 0 || current || upcoming ? (
            <Card as="section" aria-labelledby="today-list">
              <CardHeader>
                <CardTitle as="h2" id="today-list">
                  Today
                </CardTitle>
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
          {phone ? progress : null}
        </div>

        <aside aria-label="More for today" className="space-y-6">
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
                    <li key={a.id}>
                      <Link
                        href={`/approvals#approval-${a.id}`}
                        className="-mx-2 block rounded-md px-2 py-1.5 text-body transition-colors duration-200 hover:bg-surface-sunken"
                      >
                        <span className="block font-semibold">{a.title}</span>
                        {a.reason ? (
                          <span className="block text-small text-ink-muted">{a.reason}</span>
                        ) : null}
                      </Link>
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
        </aside>
      </div>

      <PillarGrid pillars={b.pillars} secondIncome={b.secondIncome} />

      <div className="grid gap-6 desktop:grid-cols-2">
        <FocusCard />
        <VisionBoard />
      </div>

      <WhyDialog
        item={explaining}
        onClose={() => setExplaining(null)}
        onOpenSource={() => {
          const item = explaining;
          setExplaining(null);
          if (!item?.linkUrl) return;
          opened(item);
          router.push(item.linkUrl);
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

function AlertsCard({ board, onChange }: { board: Board; onChange: () => void }) {
  const empty = board.alerts.length === 0;
  const [dismissing, setDismissing] = React.useState<string | null>(null);
  return (
    <Card
      as="section"
      aria-labelledby="alerts-card"
      className={cn(
        "border-l-[5px]",
        empty ? "border-l-accent" : "border-l-attention bg-attention-soft/40",
      )}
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
                        onClick={() =>
                          void apiFetch(`/api/nudges/${n.id}/act`, { method: "POST" }).then(
                            onChange,
                            () => {},
                          )
                        }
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
