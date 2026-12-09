"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ClipboardCheck } from "lucide-react";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { StatusChip } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ListRow } from "@/components/ui/list-row";
import { Notice } from "@/components/ui/notice";
import { EmptyState } from "@/components/ui/states";
import { todayIst } from "@/lib/dates";
import { ApiError, apiFetch } from "@/lib/query";
import { reviewWeekFor, weekEndOf } from "@/lib/reviews";
import { useReviewHistory, weekLabel, type Review } from "./use-reviews";

/**
 * Reviews (DESIGN §14.10, PRD §7.4): start or continue the week's review,
 * then the history of past reviews, each opening a read-only view.
 */
export function ReviewsPage() {
  const router = useRouter();
  const history = useReviewHistory();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const today = todayIst();
  const week = reviewWeekFor(today);
  const items = history.data?.pages.flatMap((p) => p.items) ?? [];
  const current = items.find((r) => r.weekStart === week);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      const review = await apiFetch<Review>("/api/reviews", {
        method: "POST",
        body: { weekStart: week },
      });
      router.push(`/reviews/${review.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't start the review. Try again.");
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-[720px] space-y-6">
      <div>
        <div className="min-w-0 animate-rise space-y-2">
          <p className="text-eyebrow font-semibold uppercase tracking-[0.14em] text-accent">
            Reflect
          </p>
          <h1 className="text-page font-semibold desktop:text-hero">Reviews</h1>
          <p className="text-body text-ink-muted">Look back on each week and plan the next.</p>
        </div>
        <p className="mt-1 text-body text-ink-muted">
          Look back at the week, rate each pillar and choose next week&apos;s focus.
        </p>
      </div>

      <Card as="section" aria-labelledby="this-week">
        <CardHeader>
          <CardTitle as="h2" id="this-week">
            Week of {weekLabel(week, weekEndOf(week), today)}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {current?.status === "FINAL" ? (
            <p className="text-body text-ink-muted">Done. You finalised this week&apos;s review.</p>
          ) : (
            <p className="text-body text-ink-muted">
              About ten minutes. Your numbers are ready; the AI draft fills in while you start.
            </p>
          )}
          {error ? <Notice tone="danger">{error}</Notice> : null}
          {current?.status === "FINAL" ? (
            <Button variant="secondary" onClick={() => router.push(`/reviews/${current.id}`)}>
              Open review
            </Button>
          ) : (
            <Button onClick={() => void start()} loading={busy}>
              <ClipboardCheck aria-hidden="true" />
              {current ? "Continue review" : "Start review"}
            </Button>
          )}
        </CardContent>
      </Card>

      <Card as="section" aria-labelledby="review-history">
        <CardHeader>
          <CardTitle as="h2" id="review-history">
            Past reviews
          </CardTitle>
        </CardHeader>
        <CardContent>
          <QueryRegion
            query={history}
            loadingLabel="Loading reviews"
            isEmpty={(d) => d.pages.every((p) => p.items.length === 0)}
            empty={
              <EmptyState
                title="No reviews yet."
                description="Your first weekly review will appear here."
              />
            }
          >
            {() => (
              <>
                <ul aria-label="Past reviews">
                  {items.map((r) => (
                    <ListRow
                      key={r.id}
                      title={weekLabel(r.weekStart, r.weekEnd, today)}
                      href={`/reviews/${r.id}`}
                      secondary={
                        r.averageScore !== null ? (
                          <span>Average score {r.averageScore}/10</span>
                        ) : (
                          <span>Not rated</span>
                        )
                      }
                      meta={
                        <StatusChip tone={r.status === "FINAL" ? "ok" : "neutral"}>
                          {r.status === "FINAL" ? "Final" : "Draft"}
                        </StatusChip>
                      }
                    />
                  ))}
                </ul>
                {history.hasNextPage ? (
                  <Button
                    variant="ghost"
                    onClick={() => void history.fetchNextPage()}
                    loading={history.isFetchingNextPage}
                  >
                    Show more
                  </Button>
                ) : null}
              </>
            )}
          </QueryRegion>
        </CardContent>
      </Card>
    </div>
  );
}
