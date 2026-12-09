"use client";

import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Approval } from "@/features/approvals/use-approvals";
import { formatDay, todayIst } from "@/lib/dates";
import type { PillarKey } from "@/lib/pillars";
import { apiFetch, apiFetchList } from "@/lib/query";

/** Mirrors the DTOs in src/server/reviews (API §7.9). */
export interface WeekMetric {
  key: string;
  label: string;
  value: string;
  kind: "count" | "number" | "percent" | "money";
}

export interface PillarWeekStats {
  pillarId: string;
  pillarKey: PillarKey;
  tasksDone: number;
  tasksSlipped: number;
  habitsDone: number;
  habitsDue: number;
  metrics: WeekMetric[];
  doneTitles: string[];
  slippedTitles: string[];
  sources: Array<{ label: string; href: string }>;
}

export interface WeekStats {
  weekStart: string;
  weekEnd: string;
  through: string;
  overall: {
    tasksDone: number;
    tasksSlipped: number;
    habitsDone: number;
    habitsDue: number;
    oneThingSet: number;
    oneThingDone: number;
    journalDays: number;
  };
  pillars: PillarWeekStats[];
}

export interface ReviewPillar {
  id: string;
  pillarId: string;
  pillarKey: PillarKey;
  name: string;
  score: number | null;
  nowText: string | null;
  targetText: string | null;
  nextText: string | null;
  summary: string | null;
  updatedAt: string;
}

export interface ReviewSummary {
  id: string;
  weekStart: string;
  weekEnd: string;
  status: "DRAFT" | "FINAL";
  focusPillars: PillarKey[];
  finalisedAt: string | null;
  averageScore: number | null;
}

export interface DraftPillar {
  pillarKey: PillarKey;
  summary: string;
  next: string | null;
}

export interface Review extends ReviewSummary {
  createdAt: string;
  updatedAt: string;
  aiDraftStatus: "PENDING" | "READY" | "FAILED";
  aiDraft: { generatedAt: string | null; pillars: DraftPillar[] } | null;
  pillars: ReviewPillar[];
  weekStats: WeekStats;
  proposals: Array<Approval & { status: string }>;
}

export const REVIEWS_KEY = ["reviews"] as const;
const DRAFT_POLL_MS = 3_000;

export function useReviewHistory() {
  return useInfiniteQuery({
    queryKey: [...REVIEWS_KEY, "list"],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const { data, meta } = await apiFetchList<ReviewSummary[]>(
        `/api/reviews?limit=20${pageParam ? `&cursor=${pageParam}` : ""}`,
      );
      return {
        items: data,
        nextCursor: typeof meta.nextCursor === "string" ? meta.nextCursor : null,
      };
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}

/** One review; polls while its AI draft is being written. */
export function useReview(id: string) {
  return useQuery({
    queryKey: [...REVIEWS_KEY, "detail", id],
    queryFn: () => apiFetch<Review>(`/api/reviews/${id}`),
    refetchInterval: (q) => (q.state.data?.aiDraftStatus === "PENDING" ? DRAFT_POLL_MS : false),
  });
}

export function useRefreshReviews() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: REVIEWS_KEY });
}

/** "1 Dec – 7 Dec" (the year only when it isn't this year). */
export function weekLabel(start: string, end: string, today = todayIst()): string {
  return `${formatDay(start, { today })} – ${formatDay(end, { today })}`;
}
