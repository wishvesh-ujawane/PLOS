"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ClipboardCheck, X } from "lucide-react";
import { StatusChip } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { DiscardDialog } from "@/components/ui/dialog";
import { Notice } from "@/components/ui/notice";
import { SessionNotice } from "@/components/ui/session-notice";
import { Stat } from "@/components/ui/stat";
import { AiText } from "@/components/ui/AiText";
import { SkeletonRegion } from "@/components/ui/skeleton";
import { formatDay, todayIst } from "@/lib/dates";
import { FocusChips, PillarNumbers } from "./ReviewParts";
import { ReviewFlow } from "./ReviewFlow";
import { useReview, weekLabel, type Review } from "./use-reviews";

/**
 * Full-screen review (DESIGN §14.10, §7.3: no app navigation): the stepper for
 * a draft, or the read-only snapshot of a finalised review (FR-REV-04). Closing
 * with answers that aren't saved yet asks first (§8.20).
 */
export function ReviewScreen({ id }: { id: string }) {
  const router = useRouter();
  const review = useReview(id);
  const [dirty, setDirty] = React.useState(false);
  const [leaving, setLeaving] = React.useState(false);
  const today = todayIst();
  const data = review.data;
  return (
    <main className="min-h-dvh bg-bg">
      <div className="mx-auto max-w-[720px] space-y-4 px-4 py-6">
        <header className="flex items-center justify-between gap-3">
          <h1 className="flex animate-rise items-center gap-2 text-page font-semibold desktop:text-hero">
            <ClipboardCheck aria-hidden="true" className="size-6 text-accent" />
            Weekly review
          </h1>
          <Link
            href="/reviews"
            onClick={(e) => {
              if (!dirty) return;
              e.preventDefault();
              setLeaving(true);
            }}
            className="inline-flex items-center gap-1 text-small font-semibold text-accent hover:underline"
          >
            <X aria-hidden="true" className="size-4" />
            Close
          </Link>
        </header>
        <SessionNotice />
        {data ? (
          <p className="text-body text-ink-muted">
            Week of {weekLabel(data.weekStart, data.weekEnd, today)}
          </p>
        ) : null}
        {/* A failed background refresh (draft polling) keeps the flow and its unsaved answers. */}
        {review.isError && !data ? (
          <Notice tone="danger">
            Couldn&apos;t load this review. Nothing was changed.{" "}
            <Link href="/reviews" className="font-semibold underline">
              Back to reviews
            </Link>
          </Notice>
        ) : !data ? (
          <SkeletonRegion label="Loading your week" lines={3} />
        ) : data.status === "FINAL" ? (
          <ReviewReadOnly review={data} />
        ) : (
          <ReviewFlow review={data} onDirtyChange={setDirty} />
        )}
      </div>
      <DiscardDialog
        open={leaving}
        onOpenChange={setLeaving}
        onDiscard={() => router.push("/reviews")}
      />
    </main>
  );
}

function ReviewReadOnly({ review }: { review: Review }) {
  const o = review.weekStats.overall;
  const statsOf = new Map(review.weekStats.pillars.map((s) => [s.pillarId, s]));
  return (
    <div className="space-y-4">
      <Notice tone="success">
        Finalised {review.finalisedAt ? formatDay(todayIst(new Date(review.finalisedAt))) : ""}.
        This is a read-only record of the week.
      </Notice>
      <div className="grid grid-cols-2 gap-4 tablet:grid-cols-3">
        <Stat label="Tasks done" value={o.tasksDone} />
        <Stat label="Slipped" value={o.tasksSlipped} />
        <Stat label="Habits" value={`${o.habitsDone} of ${o.habitsDue}`} />
      </div>
      <section aria-labelledby="focus-heading" className="space-y-2">
        <h2 id="focus-heading" className="text-heading font-semibold">
          Next week&apos;s focus
        </h2>
        <FocusChips review={review} />
      </section>
      <ul aria-label="Pillars" className="space-y-3">
        {review.pillars.map((p) => {
          const stats = statsOf.get(p.pillarId);
          return (
            <li key={p.pillarId}>
              <Card as="article" aria-labelledby={`ro-${p.pillarId}`}>
                <CardContent className="space-y-2 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 id={`ro-${p.pillarId}`} className="text-subheading font-semibold">
                      {p.name}
                    </h3>
                    <StatusChip tone="neutral">
                      {p.score !== null ? `${p.score}/10` : "Not rated"}
                    </StatusChip>
                  </div>
                  {p.summary ? <AiText text={p.summary} /> : null}
                  {stats ? <PillarNumbers stats={stats} /> : null}
                  <dl className="grid gap-1 text-small">
                    {[
                      ["Now", p.nowText],
                      ["Target", p.targetText],
                      ["Next", p.nextText],
                    ].map(([label, value]) =>
                      value ? (
                        <div key={label} className="flex gap-2">
                          <dt className="font-semibold">{label}:</dt>
                          <dd>{value}</dd>
                        </div>
                      ) : null,
                    )}
                  </dl>
                </CardContent>
              </Card>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
